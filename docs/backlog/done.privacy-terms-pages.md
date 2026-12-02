# Link Privacy Policy and Terms to sqrdao.com
**Phase**: — · **Deps**: — · **Issues**: [#323](https://github.com/sqrDAO/danang-hub-app/issues/323), [#324](https://github.com/sqrDAO/danang-hub-app/issues/324)

## Goal
The ChatGPT app directory (#323) and the Solana dApp Store (#324) need public privacy policy and terms URLs. sqrDAO already publishes both on sqrdao.com, so the app links out to them and keeps `/privacy` and `/terms` as stable app URLs that redirect there, instead of hosting its own copy.

## Files
- `src/utils/legalLinks.js` (new) — `PRIVACY_URL` and `TERMS_URL`
- `firebase.json` (edited) — hosting 301 redirects for `/privacy` and `/terms`
- `src/components/Footer.jsx` (edited) — "Legal" link group linking out
- `src/pages/auth/Login.jsx`, `src/pages/auth/Login.css` (edited) — Privacy and Terms links under the sign-in card
- `src/locales/en.json`, `src/locales/vi.json` (edited) — footer and login link labels
- `README.md` (edited) — feature list mentions the links and redirects

## Acceptance
- [ ] `/privacy` returns a 301 to `https://www.sqrdao.com/privacy-policy#da-nang-blockchain-hub`.
- [ ] `/terms` returns a 301 to `https://www.sqrdao.com/terms-and-conditions`.
- [ ] The redirects work without JavaScript.
- [ ] The footer links to both documents in a new tab with `rel="noopener noreferrer"`.
- [ ] The login page links to both documents in a new tab with `rel="noopener noreferrer"`.
- [ ] Link labels are translated in EN and VI.
- [ ] `/mcp`, `/oauth/*` and `/.well-known/*` rewrites behave as before.
- [ ] NOT: in-app legal text, a legal page component or `legal.*` locale keys.
- [ ] NOT: a consent checkbox or "by signing up you agree" gate on sign-up.
- [ ] NOT: any change to CSP, data collection, rules or functions.

## Verify
- `npm run lint && npm run build && npm test` → green (known local-only failures: `test/mcp.test.js`, SMTP timing in `test/emailTransport.test.js`)
- `firebase emulators:start --only hosting` then `curl -sI localhost:5000/privacy` and `/terms` → `301` with the `Location` above
- `/` footer and `/login` → Privacy Policy and Terms links open sqrdao.com in a new tab; switch to VI → labels translate
- regression: `curl -sI localhost:5000/.well-known/oauth-authorization-server` still reaches the oauth function; `/`, `/login`, `/oauth/consent` render as before

## Notes
- The `#da-nang-blockchain-hub` anchor comes from a parallel PR in the landing repo (sqrDAO/sqrdao-landing); until it ships, the link lands at the top of the privacy policy.
- Firebase Hosting applies `redirects` before `rewrites`, so the SPA `**` rewrite never sees `/privacy` or `/terms`.
- Plain navigation links need no CSP change (`connect-src` governs fetches, not links; `form-action` and `frame-src` are not involved).
