# OAuth: trusted client IP for per-IP limits, rate-limit /oauth/authorize
**Phase**: — · **Deps**: mcp-oauth

## Goal
Resolve #327: the loopback DCR per-IP cap keys on `fastly-client-ip` (and `req.ip` is the leftmost, client-supplied `X-Forwarded-For` entry), so a caller on the raw function URL can rotate either header to get a fresh bucket and fill the global unused-client ceiling. Key per-IP limits on an address the caller cannot forge, and cap `oauthRequests` writes from `/oauth/authorize` per IP per hour.

## Files
- `functions/oauth/clientIp.js` (new) — the peer is the last `X-Forwarded-For` entry (appended by Google's front end); trust `fastly-client-ip` only when the peer is in Google's own (non-Cloud) ranges that Firebase Hosting's origin fetches come from, else use the peer; IPv6 keyed on its /64.
- `functions/oauth/http.js` (edited) — use `clientIp`; pass the IP to authorize as well as register.
- `functions/oauth/authorize.js` (edited) — per-IP hourly bucket `oauthRateLimits/authz-ip-<ip hash>-<hour>` in the same transaction as the `oauthRequests` write; 429 page with `Retry-After` when full.
- `functions/oauth/register.js` (edited) — loopback DCR also counts against a global hourly cap `oauthRateLimits/dcr-loopback-<hour>`.
- `functions/oauth/config.js` (edited) — `LIMITS.authorizePerIpHour`, `LIMITS.loopbackPerHour`.
- `test/mcpOauth.test.js` (edited) — spoofed headers on direct requests, Hosting traffic, authorize cap.
- `docs/knowledge/mcp-oauth-design.md`, `README.md` (edited) — limits and client-IP source.

## Acceptance
- [ ] Two loopback registrations through the handler with different `fastly-client-ip` values from the same non-Hosting peer share one per-IP bucket.
- [ ] A forged leading `X-Forwarded-For` entry on a direct request does not change the bucket.
- [ ] A request whose peer is a Firebase Hosting proxy is keyed on `fastly-client-ip`, so two members behind the same proxy have separate buckets.
- [ ] IPv6 peers in one /64 share a bucket.
- [ ] Loopback DCR stops at `LIMITS.loopbackPerHour` per hour for all IPs together, and 24 times that is below `LIMITS.unusedClients`.
- [ ] `/oauth/authorize` returns 429 with `Retry-After` after `LIMITS.authorizePerIpHour` stored requests from one IP in an hour, and writes no `oauthRequests` doc then.
- [ ] Authorize requests rejected before the write (unknown client, bad redirect) do not count.
- [ ] NOT: no change to hosted-callback DCR limits, token, revoke or consent.

## Verify
- `node --test test/mcpOauth.test.js` → all pass
- `cd functions && npm run lint` → clean
- regression: `npm test`, `npm run lint`, `npm run build`

## Notes
- Prod (2026-12-01, read-only): raw `us-central1-danang-hub-app.cloudfunctions.net/oauth` and `oauth-7tffitkt2a-uc.a.run.app` are public (gen 2, ingress ALLOW_ALL). Cloud Run request logs show Hosting traffic arriving from Google-owned addresses (66.249.82.x, 192.178.14.x, 74.125.x, 66.102.x, 142.250.x, 64.233.x), raw calls from the caller's own address.
- The Functions Framework sets `trust proxy`, so `req.ip` is the leftmost `X-Forwarded-For` entry, which the caller controls.
- Residual: Apps Script `UrlFetchApp` egresses from the same Google ranges as Hosting and lets a script set any header, so a determined caller can still rotate `fastly-client-ip` there. No range filter separates the two; the global loopback cap is what keeps loopback DCR from filling the unused-client ceiling. Tradeoff: about 100 registrations from rotated IPs now lock loopback clients (Claude Code, MCP Inspector) out until the hour ends, instead of about 5,000 locking out all DCR for up to 24 h; a warning logs at 50 %.
- Not changed: hosted-callback DCR (500/hour global, no per-IP) can by design reach the 5,000 unused-client ceiling within about 10 hours. Whether Hosting overwrites a client-sent `fastly-client-ip` is not verified (needs a spoofed request to prod).
