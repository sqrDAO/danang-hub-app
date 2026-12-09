# Partner Desk sync: peak occupancy
**Phase**: — · **Deps**: booking-peak-capacity

Issue: #426

## Goal
The hourly Partner Desk sync skipped a member's day when the number of bookings overlapping 09:00–18:00 reached the desk's capacity, so a 2-seat desk with a 9–10 and an 11–12 booking left the partner member without their day. Count the peak number of people seated at one moment, with the same sweep the conflict check uses since #422.

## Files
- `functions/partnerDesks.js` (edited) — `dayAction` counts seats with `seatsTaken` over the day window; `deskCapacity` now comes from `availabilityDecision.js` (still re-exported)
- `functions/availabilityDecision.js` (edited) — owns `deskCapacity`, exports `seatsTaken`; no longer requires `partnerDesks.js`, so there is no require cycle
- `test/partnerDesks.test.js` (edited) — regression, touching, capacity 1, same-run seats, and a fast-check property against an hour-by-hour model
- `docs/knowledge/data-flow.md` (edited) — "desk is full" means peak occupancy

## Acceptance
- [ ] A 2-seat desk with approved 9–10 and 11–12 bookings on a day still gets the partner member's day created
- [ ] A 2-seat desk with 9–11 and 10–12 bookings skips that day
- [ ] Bookings that only touch (end == start), or touch the 9–18 window from outside, never share a seat
- [ ] A 1-seat desk skips a day with any booking inside 9–18
- [ ] Days the sync books in the same run still take a seat for the whole day
- [ ] NOT: changing which bookings hold a seat (cancelled, pending renewals), the one-desk-per-member rule, cancellations or reactivation
- [ ] NOT: changing `firestore.rules` or the conflict check's decisions

## Verify
- `node --test test/partnerDesks.test.js test/bookingAvailability.test.js test/bookingAvailability.property.test.js` → all pass
- `npm test` → no failures
- `npm run lint && (cd functions && npm run lint) && npm run build` → green
