# MCP: per-member rate limit and no JSON-RPC batches
**Phase**: — · **Deps**: mcp-booking-caps-301 · **Issues**: [#361](https://github.com/sqrDAO/danang-hub-app/issues/361), [#384](https://github.com/sqrDAO/danang-hub-app/issues/384)

## Goal
The 60/min MCP limit counts per credential, so a member with several connected apps gets 60/min each, and one HTTP request can carry a JSON-RPC batch of up to 100 calls.
Add a per-member 60/min counter across all of a member's credentials, reject array bodies, and align the consent-screen scope text with the server.

## Files
- `functions/mcpTokens.js` (edited) — reserve one request on `mcpMemberQuotas/{uid}` in the same transaction as the per-credential counter
- `functions/mcpBookings.js` (edited) — the daily-quota write keeps the rate-limit fields on the shared doc
- `functions/mcpServer.js` (edited) — 400 for an array body before authentication; instructions say the limit is per member
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `oauth.scopes.bookings` mentions upcoming events
- `test/mcp.test.js` (edited) — cross-token limit, batch rejection, quota write keeps rate fields
- `test/mcpOauth.test.js` (edited) — a second grant shares the member's minute
- `docs/knowledge/mcp-booking.md`, `README.md` (edited) — limit and `mcpMemberQuotas` descriptions

## Acceptance
- [ ] A member's 61st MCP request in one minute gets 429, whichever `dhm_` token or `dha_` grant carries it.
- [ ] The per-credential 60/min counter still applies.
- [ ] A request sampled before the stored minute counts toward the stored window and preserves its limit.
- [ ] Rate-limit tests control the clock, including the transition into the next minute.
- [ ] A refused request (per-member or per-credential) writes neither counter.
- [ ] A POST whose JSON body is an array gets 400 and consumes no counter.
- [ ] A `create_booking` quota write leaves `window`/`count` on `mcpMemberQuotas/{uid}` intact.
- [ ] The consent screen's bookings scope text (EN and VI) mentions upcoming events and registration status.
- [ ] NOT: a different number than 60 requests per minute.
- [ ] NOT: a new Firestore collection or rules change (the counter reuses server-only `mcpMemberQuotas`).

## Verify
- `npm test` → all pass, including the new `test/mcp.test.js` cases
- `npm run lint && npm run build` → green
- `cd functions && npm run lint` → green
- regression: existing rate-reservation and create/quota tests in `test/mcp.test.js`

## Notes
- From the issue, already done on main: non-string `scope` on refresh returns `invalid_scope` (`functions/oauth/token.js`); TTL policies for all six `oauth*` collections are declared in `firestore.indexes.json` (live state needs an owner to confirm).
- Cost: one extra document read and write per MCP request.
