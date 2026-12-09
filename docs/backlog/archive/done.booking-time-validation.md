# Booking time validation
**Phase**: — · **Deps**: —

Advisory: GHSA-wr93-pg88-p5r5 (private, 2026-12-04 security review)

## Goal
Every booking document must carry a real time range, and the availability checks must survive one that does not. A booking without usable times made the availability callables fail for its whole amenity.

## Files
- `firestore.rules` (edited) — `bookingTimesValid` on member and admin create; 24h cap on member create
- `functions/bookingTimes.js` (new) — `bookingInterval`: a booking's time range, or null when unreadable
- `functions/index.js` (edited) — `computeBookingAvailability`, `getAmenityBookingRanges` and `autoApproveDeskBooking` skip a booking with no interval
- `test/bookingTimes.test.js` (new) — helper unit tests
- `test/firestore-booking-fields.rules.test.js` (edited) — create rules for times

## Acceptance
- [ ] A member or admin create without `startTime` or `endTime` is denied
- [ ] A create whose times are not Firestore timestamps is denied
- [ ] A create with `endTime <= startTime` is denied
- [ ] A member create longer than 24 hours is denied
- [ ] `computeBookingAvailability` skips and logs a booking with unreadable times
- [ ] `getAmenityBookingRanges` skips and logs a booking with unreadable times
- [ ] NOT: updates are not re-validated, so an existing booking without times can still be cancelled or reviewed
- [ ] NOT: no change to auto-approval's hours, closure or monthly-limit logic

## Verify
- `npm test` → passes, including `bookingTimes.test.js`
- `npm run test:rules` → passes, including "a booking needs a real time range of at most a day"
- `cd functions && npm run lint` → clean
- `npm run lint && npm run build` → clean
- regression: create a desk booking, a recurring booking and a Fixed Desk plan in the emulators

## Notes
Either half alone closes the hole; they can deploy in any order. Production was checked on 2026-12-04: all 2145 bookings have both times, none inverted. 51 from March to June 2026 store them as ISO strings (50 still `approved`, since the hourly sweep compares Timestamps); `bookingInterval` reads those, and no current code path writes strings (`createBooking` converts).
