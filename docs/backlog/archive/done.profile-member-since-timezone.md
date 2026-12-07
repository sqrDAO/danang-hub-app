# Profile: read offset-free createdAt as UTC when displaying
**Phase**: — · **Deps**: member-since-timezone

## Goal
Issue [#382](https://github.com/sqrDAO/danang-hub-app/issues/382): the member's Profile page parses `createdAt` with `new Date(...)`, so an offset-free value is read in the browser's timezone and a Firestore Timestamp gives "Invalid Date", while Admin Members (#378) reads it as UTC. Share Admin Members' "Member since" formatter so both pages show the same date and "N months" text.

## Files
- `src/utils/memberSince.js` (new) — `formatMemberSince(date, t)` and `formatMemberSinceDetail(createdAt, t)`, moved from `src/pages/admin/Members.jsx`
- `src/pages/admin/Members.jsx` (edited) — imports `formatMemberSinceDetail` from the new module instead of defining both
- `src/pages/member/Profile.jsx` (edited) — "Member since" uses `formatMemberSinceDetail`; its local `formatMemberSince` is removed
- `test/memberSince.test.js` (new) — date and relative text under two timezones, Timestamp and invalid input
- `docs/backlog/todo.profile-member-since-timezone.md` (new) — this spec

## Acceptance
- [ ] `'2026-11-20T12:00:00'` shows 20/11/2026 on Profile under `TZ=Asia/Ho_Chi_Minh`.
- [ ] `'2026-11-20T12:00:00'` shows 20/11/2026 on Profile under `TZ=America/Bogota`.
- [ ] Profile and Admin Members render the "Member since" detail through the same function.
- [ ] The "N months" text is computed from the instant `memberCreatedAtDate` returns.
- [ ] A Firestore Timestamp `createdAt` renders a date, not "Invalid Date".
- [ ] A missing or unparseable `createdAt` shows `common.na`.
- [ ] NOT: no change to `memberCreatedAtDate` or `compareMembersCreatedAt`.
- [ ] NOT: no new i18n keys.
- [ ] NOT: no change to stored `createdAt` data.

## Verify
- `npm test` → all pass, includes `test/memberSince.test.js`
- `npm run lint` → exit 0
- `npm run build` → exit 0
- manual: `npm run dev`, open `/member/profile` and the same member on `/admin/members` with the browser timezone set to America/Bogota → same "Member since" date and text
- regression: Admin Members table "Created" cell and mobile card still show dd/mm/yyyy
