// GET /oauth/authorize: validate, store the request, send the member to the
// consent page. Nothing redirects before the client and redirect URI pass.
const logger = require("firebase-functions/logger");
const {ISSUER, RESOURCE, SCOPE, REQUEST_SCOPES, HOUR, LIFETIME, LIMITS} =
  require("./config");
const {sha256, randomHex, ts, expired, redirectMatches, CHALLENGE} =
  require("./util");
const {readBrowserId, browserCookie} = require("./browser");
const {isUrlClientId, resolveCimdClient} = require("./cimd");
const {networkKey} = require("./clientIp");

const CLIENT_ID = /^dhc_[a-f0-9]{32}$/;

const loadClient = async (db, clientId, now, tx) => {
  if (typeof clientId !== "string" || !CLIENT_ID.test(clientId)) return null;
  const ref = db.collection("oauthClients").doc(clientId);
  const client = (await (tx ? tx.get(ref) : ref.get())).data();
  return expired(client, now) ? null : client;
};

// Either form of client_id: a DCR id (oauthClients) or an allowlisted CIMD
// URL. Returns {client} or {error: {kind, description}}; kind
// "unavailable" means the CIMD document could not be fetched.
const resolveClient = async (db, clientId, {now = Date.now(),
  fetchCimd} = {}) => {
  if (isUrlClientId(clientId)) {
    return resolveCimdClient(clientId, {now, fetch: fetchCimd});
  }
  const client = await loadClient(db, clientId, now);
  return client ? {client} :
    {error: {kind: "invalid", description: "Unknown or expired client_id."}};
};

// Authorization response URL with RFC 9207 `iss` on success and error.
const redirectWith = (redirectUri, params) => {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries({...params, iss: ISSUER})) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
};

const errorPage = (message, status = 400) => ({status, page: message});
const errorRedirect = (redirectUri, state, error, description) => ({
  status: 302,
  location: redirectWith(redirectUri, {
    error, error_description: description, state,
  }),
});

const isText = (value) => value === undefined || typeof value === "string";
// Granted scope is always "bookings"; offline_access only asks for refresh,
// which every grant gets anyway.
const checkScope = (scope) => {
  const parts = (scope || "").split(" ").filter(Boolean);
  return parts.every((s) => REQUEST_SCOPES.includes(s)) ? SCOPE : null;
};

// Returns the error redirect for the first failing parameter, or null.
const requestError = (query) => {
  const {response_type: type, code_challenge: challenge, state} = query;
  const method = query.code_challenge_method;
  const fields = [type, challenge, method, query.resource, query.scope, state];
  if (!fields.every(isText) || (state && state.length > LIMITS.state)) {
    return ["invalid_request", "Malformed parameters."];
  }
  if (type !== "code") {
    return ["unsupported_response_type", "Only response_type=code."];
  }
  if (method !== "S256" || !CHALLENGE.test(challenge || "")) {
    return ["invalid_request", "PKCE with code_challenge_method=S256 " +
      "is required."];
  }
  if (query.resource !== undefined && query.resource !== RESOURCE) {
    return ["invalid_target", `resource must be ${RESOURCE}.`];
  }
  if (!checkScope(query.scope)) {
    return ["invalid_scope", `Supported scopes: ${REQUEST_SCOPES.join(" ")}.`];
  }
  return null;
};

// What the consent page needs about a CIMD client, which has no
// oauthClients doc: its name from the validated document.
const cimdFields = (client) => client.cimd ?
  {cimd: true, clientName: client.clientName} : {};

// Hourly buckets for stored requests (#327): each one is a Firestore write
// that anyone can trigger with a public client_id. All must have room.
const hashKey = (value) => sha256(String(value)).slice(0, 16);
const requestLimits = (db, {ip, browserId, now}) => {
  const hour = Math.floor(now / HOUR);
  const key = ip || "unknown";
  const network = networkKey(key);
  const buckets = [
    {id: `authz-${hour}`, max: LIMITS.authorizePerHour, global: true},
    {id: `authz-ip-${hashKey(key)}-${hour}`, max: LIMITS.authorizePerIpHour},
  ];
  if (network) {
    buckets.push({id: `authz-net-${hashKey(network)}-${hour}`,
      max: LIMITS.authorizePerIpHour});
  }
  if (browserId) {
    buckets.push({id: `authz-br-${hashKey(`${key} ${browserId}`)}-${hour}`,
      max: LIMITS.authorizePerBrowserHour});
  }
  const limits = db.collection("oauthRateLimits");
  return {
    buckets: buckets.map((b) => ({...b, ref: limits.doc(b.id)})),
    expiresAt: ts((hour + 2) * HOUR),
    retryAt: (hour + 1) * HOUR,
  };
};

// Hub-time clock for the 429 page, e.g. "15:00".
const hubClock = (millis) => new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit",
}).format(new Date(millis));
const tooMany = (retryAt, now, global) => ({
  status: 429,
  page: global ? "The Hub is getting too many sign-in attempts right now." :
    "Too many sign-in attempts from this network.",
  hint: `Wait until ${hubClock(retryAt)} (Da Nang time), then try again ` +
    "from your AI app.",
  headers: {"Retry-After": String(Math.ceil((retryAt - now) / 1000))},
});

// Reads every bucket, then counts the request in all of them. Returns
// {ok: false, global} (and writes nothing) when a bucket is full, else
// {ok: true, half} where half means the global bucket just reached 50%.
// No logging here: Firestore may run the callback more than once.
const takeSlot = async (tx, limits) => {
  const counts = [];
  for (const bucket of limits.buckets) {
    const counter = (await tx.get(bucket.ref)).data();
    counts.push((counter && counter.count) || 0);
  }
  const full = limits.buckets.filter((b, i) => counts[i] >= b.max);
  if (full.length) return {ok: false, global: full.some((b) => b.global)};
  let half = false;
  limits.buckets.forEach((bucket, i) => {
    if (bucket.global && counts[i] + 1 === bucket.max / 2) half = true;
    tx.set(bucket.ref, {count: counts[i] + 1, expiresAt: limits.expiresAt});
  });
  return {ok: true, half};
};

// gRPC ABORTED: the transaction lost too many retries to contention on the
// shared counters (a burst of sign-ins at once).
const isContention = (error) => error && (error.code === 10 ||
  error.code === "aborted" || error.code === "ABORTED");

// `cookie` is the request's Cookie header (browser binding, ./browser.js).
// `fetchCimd` replaces fetch for CIMD documents (tests). `ip` is the client
// address from ./clientIp.js that the hourly request limits key on.
const authorize = async (db, query, {now = Date.now(), cookie,
  fetchCimd, ip} = {}) => {
  const q = query || {};
  const {client, error} = await resolveClient(db, q.client_id,
      {now, fetchCimd});
  if (error) {
    return error.kind === "unavailable" ?
      errorPage("Couldn't load this app's registration; try again " +
        "shortly.", 503) :
      errorPage("Unknown or expired client_id.");
  }
  if (!redirectMatches(client.redirectUris, q.redirect_uri)) {
    return errorPage("redirect_uri is not registered for this client.");
  }
  const failure = requestError(q);
  if (failure) {
    return errorRedirect(q.redirect_uri, typeof q.state === "string" ?
      q.state : undefined, ...failure);
  }
  const id = randomHex(16);
  const knownBrowser = readBrowserId(cookie);
  const browserId = knownBrowser || randomHex(32);
  const ref = db.collection("oauthRequests").doc(id);
  const limits = requestLimits(db, {ip, browserId: knownBrowser, now});
  let slot;
  try {
    slot = await db.runTransaction(async (tx) => {
      const taken = await takeSlot(tx, limits);
      if (!taken.ok) return taken;
      tx.set(ref, {
        clientId: q.client_id, redirectUri: q.redirect_uri,
        codeChallenge: q.code_challenge, resource: RESOURCE,
        scope: checkScope(q.scope), state: q.state === undefined ?
          null : q.state,
        browserHash: sha256(browserId), ...cimdFields(client),
        createdAt: now, expiresAt: ts(now + LIFETIME.request),
      });
      return taken;
    });
  } catch (error) {
    if (!isContention(error)) throw error;
    logger.warn("oauth: authorize transaction contention");
    return {...errorPage("The Hub is busy with other sign-ins.", 503),
      hint: "Wait a minute, then try again from your AI app.",
      headers: {"Retry-After": "60"}};
  }
  if (slot.half) logger.warn("oauth: authorize at 50% of global hourly cap");
  if (!slot.ok) return tooMany(limits.retryAt, now, slot.global);
  return {status: 302, headers: {"Set-Cookie": browserCookie(browserId)},
    location: `${ISSUER}/oauth/consent?request=${id}`};
};

module.exports = {
  authorize, loadClient, resolveClient, redirectWith, checkScope,
};
