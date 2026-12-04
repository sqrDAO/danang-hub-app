// OAuth 2.1 authorization server constants for the MCP connector flow.
// Design: docs/knowledge/mcp-oauth-design.md (issue #263).
const ISSUER = "https://app.danangblockchainhub.com";
const RESOURCE = `${ISSUER}/mcp`;
const SCOPE = "bookings";
// offline_access is accepted on requests; refresh tokens are issued anyway.
const REQUEST_SCOPES = [SCOPE, "offline_access"];
// Phase 2 deployed the server dark (all three discovery paths answered
// 404). Phase 3 switches discovery on: the protected-resource documents (at
// the root and at /mcp) and the authorization-server document are served,
// and `mcp` points at them from its 401 when reached through Hosting.
// Setting this back to false turns sign-in discovery off again without
// touching issued grants (existing dha_ tokens keep working until revoked).
const DISCOVERY_ENABLED = true;
// Phase 4: advertise CIMD (client_id_metadata_document_supported). This is
// the CIMD rollback switch: set it to false and new connections from Claude
// and ChatGPT use dynamic registration again, while the allowlist in
// ./cimd.js keeps accepting the URLs so existing CIMD grants still refresh.
// Do not roll back by emptying the allowlist: clients keep sending the URL
// while this is advertised, and existing CIMD grants would fail at refresh.
const CIMD_ADVERTISED = true;

const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;
const LIFETIME = {
  request: 10 * 60 * SECOND,
  code: 60 * SECOND,
  access: HOUR,
  refresh: 30 * DAY,
  grant: 90 * DAY,
  unusedClient: DAY,
  usedClient: 30 * DAY,
};
const LIMITS = {
  // Hosted DCR (Claude and ChatGPT callbacks), all IPs together. Both now
  // arrive by CIMD (./cimd.js), so this is the rollback and older-client
  // path.
  hostedPerHour: 500,
  // Hosted DCR per client IP, and per IPv6 /48, per hour (GHSA-g3jf-h3ch-vxjm
  // item 6). Claude and ChatGPT register from a few shared egress IPs and
  // make a new client per fresh connection, so this is far above the
  // loopback allowance: 100 an hour is a full Hub event connecting through
  // one egress address. It is also a fifth of hostedPerHour, so filling the
  // global bucket takes five addresses, and 24 x 100 = 2,400 a day stays
  // under unusedClients: one address can never reach the hosted ceiling.
  hostedPerIpHour: 100,
  // Loopback DCR (MCP Inspector, Cursor, VS Code; Claude Code uses CIMD)
  // per client IP per hour. The Hub's members share one NAT address, so
  // this allows a workshop room, not just one person.
  loopbackPerIpHour: 30,
  // All loopback registrations together, whatever IP they claim (#327): at
  // most 2,400 a day, below unusedLoopbackClients, so loopback registration
  // never returns 503 on its own. The tradeoff: 100 registrations from
  // rotated IPs lock loopback clients out for the rest of the hour (logged
  // at 50%), not everyone for up to a day.
  loopbackPerHour: 100,
  // Stored /oauth/authorize requests (#327). Per browser (IP + the
  // __session binding cookie, when the browser already has one): one
  // person's retries. Per IP, and per IPv6 /48: a full Hub event room
  // behind one NAT address, most arriving without a cookie. Global: a
  // ceiling on writes when IPs are rotated (Apps Script, or a forged
  // Fastly-Client-IP), logged at 50%. The tradeoff: 40 rotated keys (IPv4
  // addresses or /48s) can fill it and stop every sign-in until the hour
  // ends; a lower cap is cheaper to hit, a higher one costs more writes
  // (about 4 per request: 80k an hour at the cap, a few dollars a day).
  authorizePerBrowserHour: 30,
  authorizePerIpHour: 500,
  authorizePerHour: 20000,
  // Never-used clients registered in the last 24 h, counted separately for
  // hosted and loopback registrations so that filling one ceiling never
  // returns 503 for the other. Hosted: 10 hours of hostedPerHour, which
  // takes at least five addresses (see hostedPerIpHour). Loopback: just
  // above the 2,400 a day that loopbackPerHour lets through.
  unusedClients: 5000,
  unusedLoopbackClients: 2500,
  clientName: 64,
  redirectUris: 5,
  redirectUriLength: 256,
  state: 1024,
};

const protectedResourceMetadata = () => ({
  resource: RESOURCE,
  authorization_servers: [ISSUER],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ["header"],
});

// Phase 4: CIMD for the allowlisted client_id URLs in ./cimd.js; RFC 9207
// `iss` is on every authorization response (authorize.js redirectWith).
const authorizationServerMetadata = ({cimd = CIMD_ADVERTISED} = {}) => ({
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/oauth/authorize`,
  token_endpoint: `${ISSUER}/oauth/token`,
  registration_endpoint: `${ISSUER}/oauth/register`,
  revocation_endpoint: `${ISSUER}/oauth/revoke`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  scopes_supported: REQUEST_SCOPES,
  authorization_response_iss_parameter_supported: true,
  ...(cimd ? {client_id_metadata_document_supported: true} : {}),
});

module.exports = {
  ISSUER, RESOURCE, SCOPE, REQUEST_SCOPES, DISCOVERY_ENABLED,
  CIMD_ADVERTISED, HOUR, DAY,
  LIFETIME, LIMITS,
  protectedResourceMetadata, authorizationServerMetadata,
};
