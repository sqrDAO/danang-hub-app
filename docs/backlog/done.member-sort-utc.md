# Member sort: compare offset-free creation times as UTC
**Phase**: — · **Deps**: —

## Goal
The admin member list parses an offset-free `createdAt` such as `"2026-11-20T12:00:00"` in the
viewer's local time, so admins in different timezones can see a different order. Read those
values as UTC, as date-only strings and Firestore Timestamps already are (issue #338).

## Files
- `src/utils/memberSort.js` (edited) — capture the offset in `isoCreationTime`; parse
  offset-free date-times as `value + 'Z'`.
- `test/memberSort.test.js` (edited) — offset-free case checked under two timezones.

## Acceptance
- [ ] `'2026-11-20T12:00:00'` ties with `Timestamp.fromDate(new Date('2026-11-20T12:00:00Z'))` under `TZ=UTC`.
- [ ] The same pair ties under `TZ=Asia/Ho_Chi_Minh`.
- [ ] Strings with `Z` or a `±hh:mm` offset sort exactly as before.
- [ ] Date-only strings sort exactly as before.
- [ ] Fractional seconds on an offset-free string keep nanosecond ordering.
- [ ] NOT: no change to how Timestamps, Dates or numbers are compared.
- [ ] NOT: no data migration of existing `members` docs.
- [ ] NOT: no change to how `src/pages/admin/Members.jsx` displays `createdAt` (it still formats in the viewer's local time).

## Verify
- `npm test` → all pass, including the new timezone case
- `npm run lint && npm run build` → exit 0
- regression: existing `test/memberSort.test.js` cases unchanged and green

## Notes
Decision (2026-12-01, human): fix defensively and use UTC, not hub time (+07:00). This matches
how the same helper already reads date-only strings. No code writes offset-free member
`createdAt` today (`AuthContext` uses `toISOString()`), so only hand-edited docs are affected.
