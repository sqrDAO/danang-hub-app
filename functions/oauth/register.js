// Dynamic client registration (RFC 7591) for public clients only.
const logger = require("firebase-functions/logger");
const {HOUR, LIFETIME, LIMITS} = require("./config");
const {
  sha256, randomHex, ts, isAllowedRedirect, isHostedRedirect, loopbackParts,
} = require("./util");
const {networkKey} = require("./clientIp");

const GRANTS = ["authorization_code", "refresh_token"];
const UNUSED_DOC = "dcr-unused";
const UNUSED_WINDOW_HOURS = 24;
// Control and format characters (\p{Cf} covers U+180E), line and paragraph
// separators, and letters that render blank: the Hangul fillers and the
// Braille blank.
const INVISIBLE =
  /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/gu;

const fail = (status, error, description, headers) =>
  ({status, headers, body: {error, error_description: description}});
const invalidMetadata = (description) =>
  fail(400, "invalid_client_metadata", description);

const optionalList = (value, fallback) => {
  if (value === undefined) return fallback;
  return Array.isArray(value) && value.every((v) => typeof v === "string") ?
    value : null;
};
const cleanName = (value) => {
  if (value === undefined) return "";
  if (typeof value !== "string") return null;
  // Self-declared and untrusted: drop control and invisible format
  // characters (bidi overrides and isolates, zero-width, BOM), line or
  // paragraph separators and blank-rendering letters, then cap the length.
  // A name that is blank after this is stored as "", like a missing one.
  return [...value.replace(INVISIBLE, "").trim()]
      .slice(0, LIMITS.clientName).join("");
};

// Returns {metadata} or {error}. token_endpoint_auth_method is always
// "none": RFC 7591 lets the server replace a requested value.
const validateMetadata = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {error: invalidMetadata("Send a JSON object.")};
  }
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length ||
    uris.length > LIMITS.redirectUris) {
    return {error: fail(400, "invalid_redirect_uri",
        `Send 1 to ${LIMITS.redirectUris} redirect_uris.`)};
  }
  if (!uris.every(isAllowedRedirect)) {
    return {error: fail(400, "invalid_redirect_uri",
        "Only Claude, ChatGPT and loopback callbacks are allowed.")};
  }
  const grantTypes = optionalList(body.grant_types, GRANTS);
  if (!grantTypes || !grantTypes.every((g) => GRANTS.includes(g))) {
    return {error: invalidMetadata("Only authorization_code and " +
      "refresh_token grants are supported.")};
  }
  const responseTypes = optionalList(body.response_types, ["code"]);
  if (!responseTypes || !responseTypes.every((r) => r === "code")) {
    return {error: invalidMetadata("Only the code response type is " +
      "supported.")};
  }
  const clientName = cleanName(body.client_name);
  if (clientName === null) {
    return {error: invalidMetadata("client_name must be a string.")};
  }
  return {metadata: {redirectUris: [...new Set(uris)],
    grantTypes: [...new Set(grantTypes)],
    responseTypes: [...new Set(responseTypes)], clientName}};
};

const unusedCount = (buckets, hour) => Object.entries(buckets || {})
    .filter(([key]) => Number(key) > hour - UNUSED_WINDOW_HOURS)
    .reduce((sum, [, count]) => sum + count, 0);
const pruneBuckets = (buckets, hour) => Object.fromEntries(
    Object.entries(buckets || {})
        .filter(([key]) => Number(key) > hour - UNUSED_WINDOW_HOURS));

// Hosted callbacks (Claude, ChatGPT) come from shared egress IPs, so they
// share one global hourly cap. Any loopback redirect is limited per IP and,
// because an IP can still be borrowed or rotated (#327), by a global
// loopback cap too. Returns the buckets to check, all of which must pass.
// An IPv6 key also counts against its /48 (./clientIp.js networkKey).
const limitsFor = (uris, ip, hour) => {
  const loopback = uris.some((uri) => loopbackParts(uri));
  if (!loopback) {
    return [{id: `dcr-hosted-${hour}`, max: LIMITS.hostedPerHour,
      warn: "oauth: hosted DCR at 50% of hourly cap"}];
  }
  const key = ip || "unknown";
  const network = networkKey(key);
  return [
    {id: `dcr-ip-${sha256(String(key)).slice(0, 16)}-${hour}`,
      max: LIMITS.loopbackPerIpHour},
    ...(network ? [{id: `dcr-net-${sha256(network).slice(0, 16)}-${hour}`,
      max: LIMITS.loopbackPerIpHour}] : []),
    {id: `dcr-loopback-${hour}`, max: LIMITS.loopbackPerHour,
      warn: "oauth: loopback DCR at 50% of global hourly cap"},
  ];
};

const registerClient = async (db, body, {ip, now = Date.now()} = {}) => {
  const {metadata, error} = validateMetadata(body);
  if (error) return error;
  const hour = Math.floor(now / HOUR);
  const limits = db.collection("oauthRateLimits");
  const buckets = limitsFor(metadata.redirectUris, ip, hour)
      .map((limit) => ({...limit, ref: limits.doc(limit.id)}));
  const unusedRef = limits.doc(UNUSED_DOC);
  const clientId = "dhc_" + randomHex(16);
  const retryHour = String(Math.ceil(((hour + 1) * HOUR - now) / 1000));
  // Warnings are logged after the transaction: Firestore may rerun it.
  const warnings = [];
  const result = await db.runTransaction(async (tx) => {
    warnings.length = 0;
    const counts = [];
    for (const bucket of buckets) {
      const counter = (await tx.get(bucket.ref)).data();
      counts.push((counter && counter.count) || 0);
    }
    const unused = (await tx.get(unusedRef)).data() || {};
    if (unusedCount(unused.buckets, hour) >= LIMITS.unusedClients) {
      return fail(503, "temporarily_unavailable",
          "Too many unused clients; try again later.",
          {"Retry-After": "3600"});
    }
    if (buckets.some((bucket, i) => counts[i] >= bucket.max)) {
      return fail(429, "temporarily_unavailable",
          "Registration limit reached; try again later.",
          {"Retry-After": retryHour});
    }
    buckets.forEach((bucket, i) => {
      if (bucket.warn && counts[i] + 1 === bucket.max / 2) {
        warnings.push(bucket.warn);
      }
      tx.set(bucket.ref, {count: counts[i] + 1,
        expiresAt: ts((hour + 2) * HOUR)});
    });
    const unusedBuckets = pruneBuckets(unused.buckets, hour);
    unusedBuckets[hour] = (unusedBuckets[hour] || 0) + 1;
    tx.set(unusedRef, {buckets: unusedBuckets});
    tx.set(db.collection("oauthClients").doc(clientId), {
      ...metadata, createdAt: now, registeredHour: hour, usedAt: null,
      hosted: metadata.redirectUris.every(isHostedRedirect),
      expiresAt: ts(now + LIFETIME.unusedClient),
    });
    return {status: 201, body: {
      client_id: clientId,
      client_id_issued_at: Math.floor(now / 1000),
      client_name: metadata.clientName || undefined,
      redirect_uris: metadata.redirectUris,
      grant_types: metadata.grantTypes,
      response_types: metadata.responseTypes,
      token_endpoint_auth_method: "none",
    }};
  });
  for (const message of warnings) logger.warn(message, {hour});
  return result;
};

module.exports = {
  registerClient, validateMetadata, unusedCount, cleanName, UNUSED_DOC,
  GRANTS,
};
