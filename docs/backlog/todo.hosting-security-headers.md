# Hosting: add missing security headers and tighten the CSP
**Phase**: — · **Deps**: csp-enforcement · **Issue**: [#359](https://github.com/sqrDAO/danang-hub-app/issues/359)

## Goal
Hosting sends only a CSP: add the standard hardening headers, narrow `img-src` and inline styles, and add cache rules.
Users then get fixes on the next load, and a stored image URL can no longer pull images from any HTTPS host.

## Files
- `firebase.json` (edited) — headers on `**`, a COOP rule that skips `/oauth`, CSP changes, two `Cache-Control` rules
- `docs/knowledge/csp-rollout.md` (edited) — policy boundaries, verification rows, rollback

## Acceptance
- [ ] Every Hosting response carries `X-Content-Type-Options: nosniff`.
- [ ] Every Hosting response carries `Referrer-Policy: strict-origin-when-cross-origin`.
- [ ] Every Hosting response carries `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- [ ] Every Hosting response outside `/oauth` and `/oauth/**` carries `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- [ ] NOT: send COOP on `/oauth` or `/oauth/**` (an MCP client's OAuth popup would lose `window.opener`).
- [ ] Every Hosting response carries Firebase's built-in `Strict-Transport-Security` (`max-age=31556926; includeSubDomains; preload`).
- [ ] NOT: set `Strict-Transport-Security` in `firebase.json` (Firebase overrides it; seen on the PR preview).
- [ ] `img-src` lists only `'self'`, `data:`, `blob:`, Firebase Storage, `lh3.googleusercontent.com` and the three import CDNs.
- [ ] `style-src` drops `'unsafe-inline'`; `style-src-attr 'unsafe-inline'` keeps inline style attributes.
- [ ] `/`, `/index.html`, `/sw.js`, `/login`, `/oauth/consent`, `/admin/**` and `/member/**` send `Cache-Control: no-cache`.
- [ ] Hashed `/assets/*.js` and `/assets/*.css` send `Cache-Control: public, max-age=31536000, immutable`.
- [ ] NOT: drop `http://localhost` or `ws://localhost:*` from `connect-src` (Solana Mobile Wallet Adapter needs both).
- [ ] NOT: mark unhashed `/assets/` files (logos, `og-image.jpg`, sound, favicons) immutable.
- [ ] NOT: set `Cache-Control` on function rewrites (`/mcp`, `/oauth/*` endpoints, `/.well-known/*`); they send `no-store` themselves.

## Verify
- `npm run lint && npm run build && npm test && npm --prefix functions run lint` → all pass
- `npm run emulators`, then `curl -sI localhost:5000/<path>` for `/`, `/login`, `/member/bookings`, `/sw.js`, one `/assets/*.js`, `/assets/logo.svg`, `/oauth/consent` → headers match Acceptance (no COOP on `/oauth/consent`)
- PR preview: same curl checks; sign-in page, home event banners, Google avatar render with no CSP errors in DevTools Console
- regression: walk `docs/knowledge/csp-rollout.md` verification matrix on the preview, then production

## Notes
- COOP rule is a `regex` that never matches `/oauth` paths: Hosting applies every matching rule, so a later override cannot remove a header set on `**`.
- Cache rule uses `regex` (RE2, no lookahead) to list SPA routes, so the OAuth token endpoint's `no-store` is never at risk of a Hosting override.
- Unknown root paths (redirected client-side to `/`) keep Firebase's default caching; acceptable.
- Lit (used by the Mobile Wallet Adapter modal) styles shadow roots with constructable stylesheets, which CSP does not block; its `<style>` fallback only runs on browsers without them (not Android Chrome).
- Old member/event image URLs on other hosts render broken (avatars fall back to initials). No production data audit was run.
- Rollback: revert the `firebase.json` change and redeploy Hosting.
