# Per-IP limits and separate unused-client ceilings for OAuth client registration
**Phase**: — · **Deps**: oauth-trusted-client-ip

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 6

## Goal
Registrations whose redirect URIs are all hosted (Claude, ChatGPT) are counted only against a global hourly bucket and share one unused-client ceiling with loopback registrations, so one source can use up registration for every client. Give hosted registrations per-IP buckets and give hosted and loopback registrations separate ceilings.

## Files
- `functions/oauth/config.js` (edited) — `hostedPerIpHour`, `unusedLoopbackClients`; comments explain the numbers
- `functions/oauth/register.js` (edited) — per-IP and per-/48 buckets for hosted registrations; ceiling chosen by registration class
- `functions/oauth/token.js` (edited) — first token exchange frees a slot in the client's own ceiling; refresh with a non-string `scope` answers 400
- `test/mcpOauth.test.js` (edited) — limits, ceilings and scope type
- `docs/knowledge/mcp-oauth-design.md` (edited) — DCR limits section
- `README.md` (edited) — `oauthRateLimits` row

## Acceptance
- [ ] A hosted registration counts against `dcr-hip-<ip hash>-<hour>`, capped at `LIMITS.hostedPerIpHour` (100).
- [ ] A hosted registration from an IPv6 /64 also counts against `dcr-hnet-<48 hash>-<hour>`, same cap.
- [ ] An IP at the hosted per-IP cap gets 429 with `Retry-After`.
- [ ] Another IP still registers a hosted client while the first is at its cap.
- [ ] A refused registration increments no bucket.
- [ ] `LIMITS.hostedPerHour` is at least 5 × `LIMITS.hostedPerIpHour`.
- [ ] 24 × `LIMITS.hostedPerIpHour` is below `LIMITS.unusedClients`.
- [ ] Hosted registrations count against `oauthRateLimits/dcr-unused` (ceiling 5,000).
- [ ] Loopback registrations count against `oauthRateLimits/dcr-unused-loopback` (ceiling 2,500).
- [ ] A full hosted ceiling returns 503 for hosted registrations and 201 for loopback ones.
- [ ] A full loopback ceiling returns 503 for loopback registrations and 201 for hosted ones.
- [ ] A client's first token exchange decrements only the counter it was registered in.
- [ ] `POST /oauth/token` refresh with a non-string `scope` returns 400 `invalid_scope` and does not rotate the token.
- [ ] The comment on `loopbackPerHour` no longer claims the shared ceiling cannot be filled.
- [ ] NOT: no change to the redirect URI allowlist, CIMD, authorize, or code-exchange logic.
- [ ] NOT: no change to loopback per-IP (30) or global (100) hourly caps, or to the hosted global cap (500).
- [ ] NOT: no change to `functions/index.js`, `firestore.rules` or `src/`.

## Verify
- `cd functions && npm run lint` → exit 0
- `npm test` → all pass, including the `DCR:` and `refresh with a non-string scope` tests in `test/mcpOauth.test.js`
- `npm run lint && npm run build` → exit 0
- regression: `test/mcp.test.js` and the CIMD tests in `test/mcpOauth.test.js` still pass

## Notes
Why 100 per IP: Claude and ChatGPT register from a few shared egress addresses and make a new client per fresh connection, so the loopback allowance (30) is too low; 100 an hour is a full Hub event through one egress address. Both now arrive by CIMD (`functions/oauth/cimd.js`), so DCR is their rollback path and real volume is low. 100 is a fifth of the global 500, and 2,400 a day is under the 5,000 ceiling, so one address can neither empty the hourly bucket nor reach the ceiling.

Why 2,500 loopback: the global loopback cap lets through at most 2,400 a day, so this ceiling is a backstop that the hourly cap keeps out of reach.

Residual: five or more addresses (or forged `Fastly-Client-IP` from Apps Script, see `clientIp.js`) can still fill the hosted hourly bucket and, over 10 hours, the hosted ceiling. That now stops hosted DCR only; CIMD clients and loopback tools keep working.

Rollout: `dcr-unused` keeps its name and becomes the hosted counter. Loopback clients registered before the deploy stay counted there until their hour ages out (24 h); using one decrements nothing, which only overcounts hosted by a few for a day. No migration, no Firestore rules or index change (`oauthRateLimits` is server-only; TTL on `expiresAt` already covers the new hourly buckets).
