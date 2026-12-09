# CSP enforcement rollout (#196)

Production enforces the Hosting CSP after [#248](https://github.com/sqrDAO/danang-hub-app/pull/248)
merged on 2026-11-21. Deployment is complete, but the browser verification matrix
is only partially covered: keep #196 open until the remaining flows pass. Unit
tests do not exercise browser CSP enforcement.

## Policy boundaries

- Scripts: same origin and Firebase Auth's `apis.google.com` helper only; no
  inline scripts or eval. This origin allowlist is not a nonce/hash strict CSP.
- Stylesheets come from same origin and Google Fonts; only inline `style`
  attributes are allowed (`style-src-attr 'unsafe-inline'`, #359), not
  injected `<style>` elements. Fonts use `fonts.gstatic.com`.
- Images: same origin, `data:`, `blob:`, Firebase Storage,
  `lh3.googleusercontent.com` (Google profile photos) and the three import
  CDNs (#359). A stored image URL on any other host renders broken; avatars
  fall back to initials.
- Connections name Firebase services and the pinned us-central1 callable host.
  Cover downloads name `images.lumacdn.com`, `secure-content.meetupstatic.com`
  and `img.evbuc.com` (the latter two support the imports merged in #247).
- Auth frames allow this project's firebaseapp.com domain and same origin.
  Workers/manifests are same-origin; objects are forbidden; base URLs, forms
  and embedding ancestors are restricted to same origin.
- App Check (#358, off until `VITE_APPCHECK_SITE_KEY` is set): the Firebase
  SDK loads `https://www.google.com/recaptcha/enterprise.js`, which pulls its
  code from `www.gstatic.com/recaptcha/`, renders the anchor iframe from
  `www.google.com/recaptcha/` (or `recaptcha.google.com/recaptcha/`) and
  exchanges tokens at `content-firebaseappcheck.googleapis.com`. So
  `script-src`, `frame-src` and `connect-src` carry the sources Google's
  reCAPTCHA FAQ lists, plus the App Check endpoint in `connect-src`. Nothing
  else was widened: no `style-src 'unsafe-inline'`, no new `img-src` hosts.
  Unverified until a key exists: whether reCAPTCHA injects a `<style>`
  element into our document. If the preview shows a `style-src-elem`
  violation, add that block's `'sha256-…'` hash to `style-src` rather than
  `'unsafe-inline'`.
- Wallet signing uses injected providers. Do not add arbitrary wallet origins
  to fix extension-generated violations.
- The one exception is the Solana Mobile Wallet Adapter on Android (#324): it
  talks to the wallet app on the same phone over `ws://localhost:<random port>`
  and calls `fetch("http://localhost")` to raise Chrome's local network
  permission prompt. `connect-src` allows exactly `http://localhost` and
  `ws://localhost:*` for that; both stay on the device.
- Hosting also sends `X-Content-Type-Options`, `Referrer-Policy` and
  `Permissions-Policy` (camera, microphone, geolocation off) on every
  response (#359). Firebase adds its own `Strict-Transport-Security` and
  ignores one set in `firebase.json`. SPA documents and `/sw.js` send
  `Cache-Control: no-cache`; hashed `/assets/*.js|css` are `immutable`.
  Function rewrites set their own `no-store`, so the cache rule lists SPA
  routes instead of `**`.
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` goes on every path
  except `/oauth` and `/oauth/**` (#416). `same-origin-allow-popups` keeps
  our own Google sign-in popup working. The MCP OAuth flow (`/oauth/authorize`
  redirect, `/oauth/consent`, `/oauth/consent-action`) runs in a window an AI
  app may have opened as a popup; COOP there would cut that app's
  `window.opener`. Hosting applies every matching header rule, so the COOP
  rule is an RE2 `regex` (no lookahead) that never matches `/oauth` paths,
  instead of relying on rule order. `/login` keeps COOP: the consent page
  reaches it by client-side navigation, so no new document loads. Reloading
  `/login` inside the OAuth window would still cut the opener.
- There is no remote report collector. Inspect DevTools Console/Issues and
  Network with Preserve log enabled. Record directive and origin only, never
  tokens, query strings, account details or script samples.

## Release verification

For policy changes, first use the Firebase Hosting PR preview (Vite dev does not
send Hosting headers), then repeat on production after deployment. Use a test
account and authorized test records. Record browser/version, date, environment,
commit, result and sanitized violations. An unavailable provider is **pending**,
not a pass.

### Production evidence — 2026-11-21

Checks used `https://app.danangblockchainhub.com` on commit `e889121`
(the #249 deployment, which includes #248). The
[production workflow](https://github.com/sqrDAO/danang-hub-app/actions/runs/44901477940)
and [Firestore rules tests](https://github.com/sqrDAO/danang-hub-app/actions/runs/44901477963)
passed. These CI results do not prove browser flow compatibility.

Curl checks returned HTTP 200 with `Content-Security-Policy` and no
`Content-Security-Policy-Report-Only` for `/`, `/login` and `/sw.js`. In Chrome
(version not recorded), an existing signed-in session navigated from home to
Profile, where member information and MCP token controls rendered; the admin
Bookings heading was also visible. No Content Security Policy errors appeared
in the captured logs for this limited navigation. Logs did contain an extension
`ethereum` redefinition error and a `THREE.Clock` deprecation warning; neither
establishes a CSP failure. This was not a fresh sign-in or write-flow test.

### Production evidence — 2026-12-07 (Asia/Ho_Chi_Minh)

A fresh, signed-out Chrome 158.0.8127.108 profile on macOS loaded
`app.danangblockchainhub.com` after commit `5d889d3` shipped.
[Production deployment](https://github.com/sqrDAO/danang-hub-app/actions/runs/47680222815)

The home page rendered the portal heading, one upcoming event card and 29 past
event cards. Opening the upcoming card displayed a detail dialog with the
selected event's title. The login page displayed email and
password inputs, Google, Ethereum and Solana sign-in controls. Both documents
carried an enforcing CSP. A listener attached before page scripts recorded
zero document `securitypolicyviolation` events during these checks. The
browser console also showed no CSP errors.

Chrome handed control to `/sw.js`. With the browser context offline,
reloading `/login` returned HTTP 200 from the service worker and displayed
the app shell. Standalone launch and an update from a previously installed
worker still need verification.

### Production evidence — 2026-12-08 (Asia/Ho_Chi_Minh)

A Playwright script drove Chromium 159.0.8154.6 against
`app.danangblockchainhub.com`. The served CSP was byte-identical to
`firebase.json` on `main` at `dbfd645`. A listener attached before page
scripts recorded `securitypolicyviolation` events; it recorded **zero** across
every step below. The account was an email/password **admin**, so member pages
were reached through the member routes.

- Email sign-in reached `/admin`. Sign-out returned to `/login`, and `/member`
  then redirected to `/login`.
- Nine admin and member pages rendered (dashboard, bookings, events,
  amenities, members, profile).
- A 30-minute Meeting Room booking was created through the calendar and
  conflict check, listed as Pending, then deleted by its owner.
- Luma, Meetup and Eventbrite imports each filled the form and downloaded
  the cover into the banner input (webp/jpeg, 42–172 KB). None was submitted.
- A pending event with an uploaded PNG banner was submitted; its card showed a
  `firebasestorage.googleapis.com` banner URL. The request was then deleted.
- On an emulated Pixel 7 in a persistent profile, push opt-in from Profile
  created a Google push subscription and saved the preference. Opting out
  removed the subscription.

Not CSP: the `checkBookingConflicts` and `getAmenityBookingRanges`
callables sometimes answered HTTP 400 on the bookings page. On the phone
profile, a request for `/firebase-messaging-sw.js` received the HTML app
shell (unsupported MIME type), and a push-token refresh logged
`registration-failed`. Both are server or app responses, not blocked
requests.

Cleanup: the test booking and event request were deleted in the app. The
event's banner object remains under `events/banners/`, because deleting a
request does not delete its banner. Avatar upload was not run, to avoid
replacing a real account's photo. It uses the same Storage origin as the
banner upload.

### Production evidence — 2026-12-09 (Asia/Ho_Chi_Minh)

A person ran the flows a script cannot reach, against
`app.danangblockchainhub.com` with DevTools Console log preserved and filtered
for `Content Security`:

- Google sign-in and sign-out: passed, no violations.
- Ethereum (MetaMask) and Solana (Phantom) signature sign-in: passed, no
  violations.
- An app installed before the update picked up the new service worker after a
  relaunch and navigated between pages: passed, no violations.

### Verification matrix

| Check | Result |
| --- | --- |
| `/`, `/login`, `/sw.js`: enforcing header present; report-only absent | Passed: production curl checks, 2026-11-21 |
| Signed-out home and login form | Passed in Chrome, 2026-12-07 |
| Public event list and detail dialog | Passed in Chrome, 2026-12-07 |
| Existing signed-in Profile and admin Bookings navigation | Partial: Profile/member/MCP controls rendered and Bookings heading visible; no CSP errors in captured logs |
| Email sign-in and sign-out | Passed in Chromium 159 (scripted), 2026-12-08 |
| Google popup/redirect sign-in and sign-out | Passed by hand, 2026-12-09: no CSP violations in the Console |
| EVM and Solana signature sign-in | Passed by hand, 2026-12-09: MetaMask and Phantom sign-in, no CSP violations |
| Booking availability, create and cancel own test booking | Passed in Chromium 159 (scripted), 2026-12-08: created, then deleted while pending |
| Event create/edit with uploaded banner; avatar upload | Partial: event create with banner upload passed 2026-12-08; avatar upload not run (same Storage origin) |
| Luma, Meetup and Eventbrite cover import | Passed in Chromium 159 (scripted), 2026-12-08: all three covers downloaded |
| Push opt-in and receipt of a test notification | Partial: opt-in and opt-out passed on emulated Android, 2026-12-08; receipt of a delivered notification not tested |
| PWA reload, offline navigation and worker update | Passed: offline login reload in a browser tab, 2026-12-07; installed-app worker update and navigation by hand, 2026-12-09 |
| App Check token exchange (reCAPTCHA Enterprise) | Pending: needs the site key (#358); check on the PR preview first |

For each failed request distinguish CSP blocking from CORS, auth-domain
authorization and backend errors. Add an origin only after tracing it to a
required app dependency; rerun the affected flow. Never weaken script-src to
`unsafe-inline`, `unsafe-eval` or a blanket HTTPS allowlist.

For each future policy change, verify CI and the production Hosting deployment,
then repeat the header checks and smoke flows in a fresh tab and an existing
installed PWA. For the current rollout, complete all pending matrix entries
before closing #196. The policy also applies to the service-worker response;
existing cached documents may retain the previous policy until refreshed.

## Rollback

If legitimate flows fail, change the header key in `firebase.json` back to
`Content-Security-Policy-Report-Only` in a revert PR and redeploy Hosting using
the normal production workflow. Retain the allowlist for diagnosis. Confirm
the report-only header on `/`, `/login` and `/sw.js`, then reload affected
clients. Do not roll back Firestore rules or authentication checks.
