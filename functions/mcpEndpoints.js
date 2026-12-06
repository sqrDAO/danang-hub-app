const {getAuth} = require("firebase-admin/auth");
const {onCall, onRequest} = require("firebase-functions/v2/https");
const {computeBookingAvailability} = require("./bookingAvailability");
const {db} = require("./firebaseAdmin");
const {isWithinAmenityHours} = require("./slotChecks");

// Lazy SDK loading keeps unrelated functions free of MCP cold-start cost.
const mcpTokenService = () => require("./mcpTokens")
    .createTokenService(db, getAuth());
exports.manageMcpToken = onCall(
    (request) => mcpTokenService().manage(request));
exports.mcp = onRequest(
    {cors: false, timeoutSeconds: 60, maxInstances: 10},
    async (req, res) => {
      const {createBookingTools} = require("./mcpBookings");
      const {createHttpHandler} = require("./mcpServer");
      const handlers = createBookingTools(db, {
        computeBookingAvailability, isWithinAmenityHours,
      });
      const origins = ["https://app.danangblockchainhub.com",
        "https://danang-hub-app.web.app",
        "https://danang-hub-app.firebaseapp.com"];
      const handle = createHttpHandler(
          mcpTokenService().authenticate, handlers, origins);
      await handle(req, res);
    });

// OAuth 2.1 authorization server for MCP connectors (#263). Reached through
// Hosting rewrites on app.danangblockchainhub.com; requires stay lazy so the
// token endpoint's cold start stays low. `mcp` advertises it in its 401 and
// accepts its dha_ access tokens only for requests that came through Hosting
// on that origin (functions/oauth/resource.js).
// It also serves the consent page's POST /oauth/consent-action, which needs
// the browser-binding cookie that only a Hosting rewrite forwards.
const oauthConsentDeps = () => ({
  // checkRevoked: a member whose sessions were revoked cannot approve with a
  // still-unexpired ID token.
  verifyIdToken: (idToken) => getAuth().verifyIdToken(idToken, true),
  service: () => require("./oauth/consent").createConsentService(
      db, getAuth(), mcpTokenService().requireUser),
});
exports.oauth = onRequest(
    {cors: false, timeoutSeconds: 30, maxInstances: 10},
    (req, res) => require("./oauth/http")
        .createOauthHandler(db, {consent: oauthConsentDeps})(req, res));
