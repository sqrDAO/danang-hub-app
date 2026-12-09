# Booking availability: pure decision and peak occupancy
**Phase**: — · **Deps**: —

Issue: #422

## Goal
`computeBookingAvailability` refused a desk request when the count of overlapping bookings reached capacity, so a 2-seat desk with 9–10 and 11–12 bookings refused 9–12 though one seat is ever taken. Split the rule into a pure function, count peak concurrent occupancy instead, and pin it down with unit and property tests.

## Files
- `functions/availabilityDecision.js` (new) — pure `decideAvailability` and `peakOccupancy` (sweep line); no Firestore
- `functions/bookingAvailability.js` (edited) — loads active bookings, calls `decideAvailability`, logs unreadable ones
- `src/services/localDevStore.js` (edited) — local dev conflict check counts peak occupancy too
- `src/utils/bookingRange.js` (edited) — export `getPeakBookingCount` for the local dev store
- `test/bookingAvailability.test.js` (new) — regression and edge cases
- `test/bookingAvailability.property.test.js` (new) — fast-check properties against an hour-by-hour model, and server vs local dev store
- `test/monthlyHours.test.js` (edited) — generated client/server differential cases across hub month boundaries
- `package.json`, `package-lock.json` (edited) — `fast-check` dev dependency
- `CLAUDE.md`, `README.md`, `docs/knowledge/data-flow.md` (edited) — describe the peak rule and the new module

## Acceptance
- [ ] A 2-seat desk with approved 9–10 and 11–12 bookings accepts a 9–12 request
- [ ] A 2-seat desk with 9–11 and 10–12 bookings refuses a 9–12 request
- [ ] Bookings that only touch the request (end == start) never conflict
- [ ] Desks with capacity ≤ 1 and every non-desk amenity stay single-occupancy
- [ ] The excluded booking id, pending renewal days and bookings with unreadable times are ignored, as before
- [ ] `computeBookingAvailability` still returns `{hasConflicts, conflicts}`, with `conflicts` listing every overlapping booking (MCP busy ranges)
- [ ] The local dev store and the server decide alike on generated cases
- [ ] NOT: changing which statuses hold a seat, the overlap predicate, or the transactional desk auto-approval
- [ ] NOT: changing `firestore.rules`
- [ ] NOT: changing the Partner Desk sync's own per-day seat count (`functions/partnerDesks.js`)

## Verify
- `node --test test/bookingAvailability.test.js test/bookingAvailability.property.test.js` → all pass
- `npm test` → no failures
- `npm run lint && (cd functions && npm run lint) && npm run build` → green
- regression: `npm run test:rules` (MCP rules tests stub `computeBookingAvailability`) → no failures

## Notes
A conflict with no length inside the request (only an empty request or an empty booking, which `firestore.rules` and the slot checks refuse) counts as one seat throughout, so those cases decide exactly as the old count did.
