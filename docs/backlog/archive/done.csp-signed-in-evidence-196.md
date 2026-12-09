# CSP signed-in flow evidence
**Phase**: — · **Deps**: — · **Issue**: [#196](https://github.com/sqrDAO/danang-hub-app/issues/196)

## Goal
Record production CSP evidence for the signed-in flows a scripted browser can
reach, then the Google, wallet and installed-PWA checks a person ran by hand.

## Files
- `docs/knowledge/csp-rollout.md` (edited) — 2026-12-08 and 2026-12-09 evidence and matrix rows

## Acceptance
- [ ] Evidence names browser, date, environment and the tested account role.
- [ ] Email sign-in/out, booking, event banner upload, three imports and push opt-in are marked passed.
- [ ] Avatar upload is marked partial, with the reason it was not run.
- [ ] Google, EVM/Solana and installed-PWA rows are marked passed, as run by hand on 2026-12-09.
- [ ] Test records created during the run are listed with their cleanup.
- [ ] NOT: policy changes in `firebase.json`.
- [ ] NOT: closing #196 while matrix rows remain pending.

## Verify
- `git diff --check` → no whitespace errors.
- `npm run lint`, `npm test`, `npm run build` → pass (docs-only change).
- Compare `curl -sI https://app.danangblockchainhub.com/` CSP with `firebase.json` → identical.
