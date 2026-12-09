# Admin Members: read offset-free createdAt as UTC when displaying
**Phase**: — · **Deps**: —

## Goal
The admin Members page parses `createdAt` with `new Date(...)`, so an offset-free value such as
`"2026-11-20T12:00:00"` is read in the browser's timezone and shows a different hub date (and
"N months") per viewer, disagreeing with the list order. Read it through the same UTC
convention the sort uses, then format in Asia/Ho_Chi_Minh (issue #353).

## Files
- `src/utils/memberSort.js` (edited) — export `memberCreatedAtDate(value)`: the sort's own parser, returned as a `Date` (`null` when unknown).
- `src/pages/admin/Members.jsx` (edited) — the "Member since" detail, the table "Created" cell and the mobile card "Created" field use it.
- `test/memberSort.test.js` (edited) — helper plus displayed hub date checked under two timezones.

## Acceptance
- [ ] `'2026-11-20T12:00:00'` formats as the same dd/mm/yyyy under `TZ=Asia/Ho_Chi_Minh` and `TZ=America/Bogota` (UTC-5).
- [ ] `'2026-11-20T20:00:00'` (UTC) displays as 21/11/2026, the hub date of the instant the sort uses.
- [ ] Strings with `Z` or a `±hh:mm` offset, date-only strings and Firestore Timestamps give the same instant the sort uses.
- [ ] The "N months" text is computed from that same instant.
- [ ] A missing or unparseable `createdAt` shows `common.na` instead of "Invalid Date".
- [ ] NOT: no change to `compareMembersCreatedAt` ordering.
- [ ] NOT: no change to `src/pages/member/Profile.jsx` (same pattern, separate follow-up) or to stored `createdAt` data.
- [ ] NOT: no new i18n keys.

## Verify
- `npm test` → all pass, including the new two-timezone case
- `npm run lint && npm run build` → exit 0
- regression: existing `test/memberSort.test.js` and `test/timezone.test.js` cases unchanged and green

## Notes
Offset-free = UTC is the #347 decision (`docs/backlog/archive/done.member-sort-utc.md`), kept here so the
displayed date and the row order cannot disagree. The relative text keeps its 30-day-month
approximation.
