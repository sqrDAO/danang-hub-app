# OAuth: trusted client IP for per-IP limits, rate-limit /oauth/authorize
**Phase**: — · **Deps**: mcp-oauth

## Goal
Resolve #327: the loopback DCR per-IP cap keys on `fastly-client-ip` (and `req.ip` is the leftmost, client-supplied `X-Forwarded-For` entry), so a caller on the raw function URL can rotate either header to get a fresh bucket and fill the global unused-client ceiling. Key per-IP limits on an address the caller cannot forge, and bound `oauthRequests` writes from `/oauth/authorize` per browser, per IP and globally.

## Files
- `functions/oauth/clientIp.js` (new) — peer = last `X-Forwarded-For` entry (ports and `[v6]:port` parsed; socket address when it does not parse); trust `fastly-client-ip` only from a peer in Google's own non-Cloud IPv4/IPv6 front-end ranges; IPv6 keyed on its /64, and also counted per /48; reports a "peer" request from Google's own ranges (`google`) or Google Cloud (`cloud`).
- `functions/oauth/googleRanges.json` (new) — `goog.json` and `goog.json` minus `cloud.json` (2026-11-30) for that flag.
- `functions/oauth/http.js` (edited) — pass the IP to register and authorize; log only anomalies plus a 1 % sample; per-result hint on error pages.
- `functions/oauth/authorize.js` (edited) — global, per-IP, per-/48 and per-browser hourly buckets in the `oauthRequests` transaction; 429 page that names the Hub-time hour to retry at; 503 page on transaction contention; warnings logged after the transaction.
- `functions/oauth/register.js` (edited) — loopback DCR also counts against `dcr-loopback-<hour>` and, for IPv6, `dcr-net-<hash>-<hour>`; warnings logged after the transaction.
- `functions/oauth/config.js` (edited) — the limits below.
- `test/mcpOauth.test.js` (edited); `docs/knowledge/mcp-oauth-design.md`, `README.md` (edited).

## Acceptance
- [ ] Loopback registrations from one non-Hosting peer with different `fastly-client-ip` values share one per-IP bucket.
- [ ] A forged leading `X-Forwarded-For` entry on a direct request does not change the bucket.
- [ ] A request from an IPv4 Hosting peer is keyed on `fastly-client-ip`.
- [ ] A request from an IPv6 Hosting peer is keyed on `fastly-client-ip`.
- [ ] IPv6 peers in one /64 share a bucket.
- [ ] IPv6 /64s in one /48 share a network bucket.
- [ ] A last `X-Forwarded-For` entry with a port is keyed on the address without the port.
- [ ] An unparsable last entry is keyed on the socket address, never on `req.ip`.
- [ ] A "peer" request from Google's own ranges logs a warning every time.
- [ ] A "peer" request from Google Cloud ranges logs only in the 1 % sample.
- [ ] A request with no usable address logs a warning.
- [ ] Other requests log at most a 1 % sample.
- [ ] Loopback DCR stops at `LIMITS.loopbackPerHour` per hour across all IPs.
- [ ] 24 × `LIMITS.loopbackPerHour` is below `LIMITS.unusedClients`.
- [ ] Authorize returns 429 with `Retry-After` once one IP has `LIMITS.authorizePerIpHour` stored requests in the hour.
- [ ] A capped authorize request writes no `oauthRequests` doc.
- [ ] One browser (IP + `__session`) is capped at `LIMITS.authorizePerBrowserHour` while a new browser on the same IP still gets through.
- [ ] Authorize returns 429 for any IP once `LIMITS.authorizePerHour` requests are stored in the hour.
- [ ] A full global bucket shows a 429 page that does not blame the member's network.
- [ ] Transaction contention shows a 503 page with `Retry-After: 60`.
- [ ] A request refused by one bucket increments no other bucket.
- [ ] Authorize requests rejected before the write (unknown client, bad redirect) do not count.
- [ ] The 429 page says which Hub-time hour to retry at and drops the "add the connector again" hint.
- [ ] NOT: no change to hosted-callback DCR limits, token, revoke or consent.

## Verify
- `node --test test/mcpOauth.test.js` → all pass
- `cd functions && npm run lint` → clean
- regression: `npm test`, `npm run test:rules`, `npm run lint`, `npm run build`

## Notes
- Limits (per hour) and why. Hub members sit behind one NAT address; a big Hub event is ~100 people.
  - Authorize per browser 30: a member retrying sign-in many times. Most first visits carry no `__session` cookie yet and count only per IP.
  - Authorize per IP 500: 100 people × 3 attempts = 300, plus margin.
  - Authorize per IPv6 /48: 500, the same as per IP, so one allocation counts as one network.
  - Authorize global 20,000: filling it takes 40 keys (IPv4 addresses or /48s). At about 4 writes a request that is 80k writes an hour at the cap, a few dollars a day. Warning at 50 %.
  - Loopback DCR per IP 30 (was 10): a room setting up MCP Inspector, Cursor or VS Code (Claude Code uses CIMD, not DCR).
  - Loopback DCR global 100: 24 × 100 = 2,400 is below the 5,000 unused-client ceiling, which leaves room for hosted-callback clients.
- Tradeoff: rotating IPs (Apps Script, or a forged `fastly-client-ip` if Hosting does not overwrite it) can use up a global cap. That locks out loopback DCR or authorize until the hour ends, which is better than unbounded writes or a 24 h DCR lockout.
- Prod (2026-12-01, read-only): the raw URLs `us-central1-danang-hub-app.cloudfunctions.net/oauth` and `oauth-7tffitkt2a-uc.a.run.app` are public (gen 2, ingress ALLOW_ALL). Hosting traffic arrives from Google-owned IPv4 addresses (66.249.82.x, 192.178.14.x, 74.125.x, 66.102.x, 142.250.x, 64.233.x). The Functions Framework sets `trust proxy`.
- Not verified (needs spoofed requests to prod): whether Hosting overwrites a client-sent `fastly-client-ip`, and whether the last `X-Forwarded-For` entry is always the real peer.
- Not changed: hosted-callback DCR (500/hour global, no per-IP limit) can by design reach the unused-client ceiling in about 10 h.
