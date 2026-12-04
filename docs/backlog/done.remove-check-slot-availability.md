# Remove checkSlotAvailability
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 5

## Goal
Stop handing out other members' booking ids and times. `checkSlotAvailability` needed no sign-in and nothing calls it, and `checkBookingConflicts` returned the overlapping bookings to any member although the client only reads the verdict.

## Files
- `functions/index.js` (edited) — delete `checkSlotAvailability` and the now unused `isWithinBusinessHours` and `isWeekday`; `checkBookingConflicts` returns only `hasConflicts`
- `README.md`, `docs/knowledge/data-flow.md`, `.github/copilot-instructions.md` (edited) — drop the function from the tables

## Acceptance
- [ ] `functions/index.js` exports no `checkSlotAvailability`
- [ ] `checkBookingConflicts` responds with `{hasConflicts}` and no `conflicts` list
- [ ] NOT: no change to which slots `checkBookingConflicts` accepts or refuses
- [ ] NOT: `getAmenityBookingRanges` is untouched

## Verify
- `git grep -n checkSlotAvailability -- functions src` → no matches
- `cd functions && npm run lint` → clean
- `npm run lint && npm run build && npm test` → clean
- regression: book a desk and a meeting room in the emulators; a taken slot is still refused

## Notes
The deploy job runs `firebase deploy --only functions --non-interactive`, which aborts when a deployed function is missing from source. Delete the live function first: `firebase functions:delete checkSlotAvailability --region us-central1 --project danang-hub-app`.
