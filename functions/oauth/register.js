// Dynamic client registration (RFC 7591) for public clients only.
const logger = require("firebase-functions/logger");
const {HOUR, LIFETIME, LIMITS} = require("./config");
const {
  sha256, randomHex, ts, isAllowedRedirect, isHostedRedirect,
} = require("./util");
const {networkKey} = require("./clientIp");

const GRANTS = ["authorization_code", "refresh_token"];
// Unused-client counters, one per registration class (./config.js
// unusedClients). The hosted one keeps the name the single shared counter
// had.
const UNUSED_DOC = "dcr-unused";
const UNUSED_LOOPBACK_DOC = "dcr-unused-loopback";
const unusedCeiling = (hosted) => hosted ?
  {doc: UNUSED_DOC, max: LIMITS.unusedClients} :
  {doc: UNUSED_LOOPBACK_DOC, max: LIMITS.unusedLoopbackClients};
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

const hash16 = (value) => sha256(String(value)).slice(0, 16);
// Per-IP bucket, plus the IPv6 /48 one when the key is an IPv6 /64
// (./clientIp.js networkKey).
const perIp = (prefix, ip, hour, max) => {
  const key = ip || "unknown";
  const network = networkKey(key);
  return [
    {id: `dcr-${prefix}ip-${hash16(key)}-${hour}`, max},
    ...(network ?
      [{id: `dcr-${prefix}net-${hash16(network)}-${hour}`, max}] : []),
  ];
};

// The buckets to check, all of which must pass. Every registration is
// limited per IP and per IPv6 /48 and, because an IP can still be borrowed
// or rotated (#327), by a global cap for its class. Hosted callbacks
// (Claude, ChatGPT) come from shared egress IPs, so their per-IP allowance
// is larger and counted apart from the loopback one (./config.js LIMITS).
const limitsFor = (hosted, ip, hour) => hosted ? [
  ...perIp("h", ip, hour, LIMITS.hostedPerIpHour),
  {id: `dcr-hosted-${hour}`, max: LIMITS.hostedPerHour,
    warn: "oauth: hosted DCR at 50% of hourly cap"},
] : [
  ...perIp("", ip, hour, LIMITS.loopbackPerIpHour),
  {id: `dcr-loopback-${hour}`, max: LIMITS.loopbackPerHour,
    warn: "oauth: loopback DCR at 50% of global hourly cap"},
];

const registerClient = async (db, body, {ip, now = Date.now()} = {}) => {
  const {metadata, error} = validateMetadata(body);
  if (error) return error;
  const hour = Math.floor(now / HOUR);
  const limits = db.collection("oauthRateLimits");
  // Hosted means every redirect is a hosted callback; one loopback
  // redirect makes it a loopback registration. The client document keeps
  // the flag so token.js frees the slot in the same counter.
  const hosted = metadata.redirectUris.every(isHostedRedirect);
  const buckets = limitsFor(hosted, ip, hour)
      .map((limit) => ({...limit, ref: limits.doc(limit.id)}));
  const ceiling = unusedCeiling(hosted);
  const unusedRef = limits.doc(ceiling.doc);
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
    if (unusedCount(unused.buckets, hour) >= ceiling.max) {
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
      hosted,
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
  UNUSED_LOOPBACK_DOC, unusedCeiling, GRANTS,
};
