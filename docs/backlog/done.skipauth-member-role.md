# Skip-auth preview as a regular member
**Phase**: — · **Deps**: — · **Issue**: [#440](https://github.com/sqrDAO/danang-hub-app/issues/440)

## Goal
Let the skip-auth preview sign in as a regular member, not only as an admin, so member-only UI (such as the monthly desk-hours block on My Bookings) can be previewed and screenshotted without editing code. Admin stays the default, and the stub stays out of production builds.

## Files
- `src/utils/localDevMode.js` (edited) — `resolveLocalDevRole` reads `VITE_SKIP_AUTH_ROLE`; the stub profile's `membershipType` follows it
- `.env.skipauth-member` (new) — Vite mode file for the member preview (`VITE_SKIP_AUTH=true`, `VITE_SKIP_AUTH_ROLE=member`)
- `package.json` (edited) — `dev:skipauth:member` script (`vite --mode skipauth-member`)
- `src/contexts/LocalDevAuthProvider.jsx` (edited) — the console notice names the preview role
- `test/localDevMode.test.js` (edited) — role resolution cases
- `README.md` (edited) — documents `dev:skipauth:member` and `VITE_SKIP_AUTH_ROLE`

## Acceptance
- [ ] `npm run dev:skipauth` still signs in as an admin
- [ ] `npm run dev:skipauth:member` signs in as a member
- [ ] `VITE_SKIP_AUTH_ROLE=member npm run dev:skipauth` signs in as a member
- [ ] Any `VITE_SKIP_AUTH_ROLE` value other than `member` falls back to admin
- [ ] As a member, `/member/bookings` shows the "Desk hours this month" block
- [ ] As a member, `/admin` redirects to `/member`, as for real members
- [ ] NOT: any trace of the stub (`local-dev@localhost`, `VITE_SKIP_AUTH_ROLE`) in `dist/` after `npm run build`
- [ ] NOT: changes to the real `AuthProvider`, routes or Firebase services

## Verify
- `npm run lint && npm run build && npm test && npm run knip` → green, no new knip findings
- `grep -rl 'local-dev@localhost\|VITE_SKIP_AUTH_ROLE\|Local Preview' dist/` → prints nothing
- `npm run dev:skipauth` → member home shows "Admin View"
- `npm run dev:skipauth:member` → no "Admin View"; `/member/bookings` shows "Desk hours this month"; `/admin` lands on `/member`
- regression: `test/localDevMode.test.js`, `test/emailVerification.test.js`

## Notes
`.env.skipauth-member` is its own Vite mode, so it repeats `VITE_SKIP_AUTH=true`; a mode loads only `.env.<mode>` (plus `.env`, `.env.local`). Never put `VITE_SKIP_AUTH_ROLE` in `.env.local`: harmless alone, but keep all skip-auth flags in the mode files.
