// Request router for the `oauth` function (Hosting rewrites send the
// well-known and /oauth/* endpoints here). No MCP SDK is loaded.
const logger = require("firebase-functions/logger");
const {
  protectedResourceMetadata, authorizationServerMetadata, DISCOVERY_ENABLED,
  CIMD_ADVERTISED,
} = require("./config");
const {clientIp} = require("./clientIp");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, " +
    "MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};
const METADATA = {
  "/.well-known/oauth-protected-resource": protectedResourceMetadata,
  "/.well-known/oauth-protected-resource/mcp": protectedResourceMetadata,
  "/.well-known/oauth-authorization-server": authorizationServerMetadata,
};

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) =>
  ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;",
    "'": "&#39;"})[c]);
const DEFAULT_HINT = "Go back to your AI app and add the Hub connector again.";
const errorPage = (message, hint = DEFAULT_HINT) => "<!doctype html>" +
  "<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" " +
  "content=\"width=device-width\"><title>Sign-in error</title></head><body>" +
  "<h1>Can't start sign-in</h1><p>" + escapeHtml(message) + "</p><p>" +
  escapeHtml(hint) + "</p></body></html>";

// Share of requests that log their client-IP source at info level, so the
// hosting/peer mix stays visible without one log line per request.
const IP_LOG_SAMPLE = 0.01;

// What to log about a request's client IP: [level, message] or null. Only
// anomalies are logged every time, never the address itself.
const ipLogEntry = ({ip, source, googlePeer}, random = Math.random) => {
  // Every request without an address shares one "unknown" bucket.
  if (!ip) return ["warn", "oauth: no usable client ip"];
  // Google's own address keyed as a peer: Hosting's origin addresses may
  // have moved outside HOSTING_PEER_RANGES, or a Hosting request lost its
  // Fastly-Client-IP. Members would then share the proxy's bucket.
  if (googlePeer === "google") {
    return ["warn", "oauth: Google peer without trusted ip"];
  }
  if (random() >= IP_LOG_SAMPLE) return null;
  // Any GCP host can send these, so they are sampled like normal traffic.
  return googlePeer === "cloud" ?
    ["warn", "oauth: Google Cloud peer (sampled)"] :
    ["info", `oauth: client ip source ${source} (sampled)`];
};

// Per-IP limits key on an address the caller cannot forge (./clientIp.js).
const limitedIp = (req) => {
  const result = clientIp(req);
  const entry = ipLogEntry(result);
  if (entry) logger[entry[0]](entry[1], {path: req.path});
  return result.ip;
};

const sendResult = (res, result, cors) => {
  res.set({...(cors ? CORS : {}), ...(result.headers || {})});
  if (result.location) {
    res.set("Location", result.location).status(302).end();
  } else if (result.page) {
    res.set("Content-Type", "text/html; charset=utf-8")
        .status(result.status).send(errorPage(result.page, result.hint));
  } else {
    res.status(result.status).json(result.body);
  }
};

// Same-origin browser endpoints: no CORS headers.
const NO_CORS = ["/oauth/authorize", "/oauth/consent-action"];

const route = (db, req, now, {consent, fetchCimd}) => {
  const options = {now, headers: req.headers, fetchCimd};
  const handlers = {
    "POST /oauth/register": () => require("./register")
        .registerClient(db, req.body, {ip: limitedIp(req), now}),
    "GET /oauth/authorize": () => require("./authorize")
        .authorize(db, req.query, {now, cookie: req.headers.cookie,
          fetchCimd, ip: limitedIp(req)}),
    "POST /oauth/consent-action": () => require("./consent")
        .consentAction(consent(), req, now),
    "POST /oauth/token": () => require("./token")
        .token(db, req.body, options),
    "POST /oauth/revoke": () => require("./token")
        .revoke(db, req.body, options),
  };
  return handlers[`${req.method} ${req.path}`];
};

// `discovery` defaults to DISCOVERY_ENABLED; tests pass false to check the
// dark (404) mode that phase 2 shipped. `consent` lazily returns
// {verifyIdToken, service} for /oauth/consent-action. `fetchCimd` replaces
// fetch for CIMD documents, `cimdAdvertised` the CIMD_ADVERTISED switch
// (tests only).
const createOauthHandler = (db, {now = () => Date.now(),
  discovery = DISCOVERY_ENABLED, consent, fetchCimd,
  cimdAdvertised = CIMD_ADVERTISED} = {}) =>
  async (req, res) => {
    // private: Hosting's CDN must neither cache a response nor drop the
    // __session cookie that authorize sets.
    res.set("Cache-Control", "private, no-store");
    const path = req.path;
    const cors = !NO_CORS.includes(path);
    if (req.method === "OPTIONS" && cors) {
      res.set(CORS).status(204).end();
      return;
    }
    if (METADATA[path] && req.method === "GET") {
      if (discovery) {
        res.set(CORS).status(200)
            .json(METADATA[path]({cimd: cimdAdvertised}));
      } else {
        res.set(CORS).status(404).json({error: "not_found"});
      }
      return;
    }
    const handler = route(db, req, now(), {consent, fetchCimd});
    if (!handler) {
      sendResult(res, {status: 404, body: {error: "not_found"}}, cors);
      return;
    }
    try {
      sendResult(res, await handler(), cors);
    } catch (error) {
      logger.error("oauth: request failed", {path, message: error.message});
      sendResult(res, {status: 500, body: {error: "server_error"}}, cors);
    }
  };

module.exports = {createOauthHandler, escapeHtml, ipLogEntry};
