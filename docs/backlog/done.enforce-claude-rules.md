# Enforce CLAUDE.md rules with lint and tests
**Phase**: — · **Deps**: — · **Issue**: #421

## Goal
Four CLAUDE.md rules rely on agents remembering them: the service-layer boundary, locale parity, the Functions region pin, and no `eslint-disable` for the clean-code caps. Turn each into a lint rule or an `npm test` check, fix the existing violations, and shorten CLAUDE.md to name the check.

## Files
- `eslint.config.js` (edited) — `no-restricted-imports` for `firebase/*` in `src/**` (off in `src/services/**`; `firebase/auth` allowed in `src/contexts/AuthContext.jsx`); `eslint-comments/no-restricted-disable` for the cap rules in `src/**`
- `package.json`, `package-lock.json` (edited) — add `@eslint-community/eslint-plugin-eslint-comments` dev dependency
- `src/services/members.js` (edited) — `readMemberProfile`, `createMemberProfile`, `setMemberWalletAddress`
- `src/contexts/AuthContext.jsx` (edited) — use those instead of `firebase/firestore`
- `src/services/bookings.js` (edited) — `clearBookingField` sentinel helper
- `src/pages/admin/Bookings.jsx` (edited) — use it instead of importing `deleteField`
- `test/locales.test.js` (new) — key parity (ignoring `_one`), placeholder parity, literal `t('a.b')` keys exist in `en.json`
- `test/regionPin.test.js` (new) — `REGION` in `functions/index.js` matches `src/services/firebase.js`, `src/services/mcpTokens.js`, every `region` in `firebase.json` rewrites and its CSP `connect-src` functions host
- `CLAUDE.md` (edited) — each rule names its check

## Acceptance
- [ ] `npm run lint` fails when a file in `src/` outside `src/services/` imports `firebase/firestore`
- [ ] `npm run lint` fails on `// eslint-disable-next-line complexity` in `src/`
- [ ] `npm test` fails when `vi.json` lacks a non-`_one` key of `en.json`
- [ ] `npm test` fails when a key's `{{placeholders}}` differ between locales
- [ ] `npm test` fails when a literal `t('x.y')` in `src/` names a key missing from `en.json`
- [ ] `npm test` fails when any of the 5 region sites disagrees with `REGION`
- [ ] `AuthContext.jsx` imports nothing from `firebase/firestore`
- [ ] NOT: changing what AuthContext reads or writes (same docs, same fields)
- [ ] NOT: rules for the ISO-timestamp convention or lazy routes

## Verify
- `npm run lint && npm run build && npm test` → all green
- add `import 'firebase/firestore'` to `src/pages/Home.jsx` → `npm run lint` errors; revert
- regression: sign in with Google and email in `npm run dev`; admin cancels and re-approves a booking (cancelledReason cleared)

## Notes
- AuthProvider never runs in local-dev mode (`App.jsx` swaps in `LocalDevAuthProvider`), so the new member helpers need no `LOCAL_DEV_MODE` branch.
- `eslint-suppressions.json` (bulk suppressions for existing complexity errors) is not an inline disable and stays out of scope.
