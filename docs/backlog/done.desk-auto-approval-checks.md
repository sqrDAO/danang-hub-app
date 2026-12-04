# Desk auto-approval runs the slot checks itself
**Phase**: — · **Deps**: booking-time-validation

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 1.

## Goal
`autoApproveDeskBooking` trusts a booking a member wrote straight to Firestore: it
checks capacity only, outside a transaction, and the monthly desk-hours read can miss
bookings. Make the trigger run the same slot checks as `checkBookingConflicts`, count
and approve atomically, and read every booking that has hours in the month.

## Files
- `functions/slotChecks.js` (new) — the day/hours helpers moved out of `functions/index.js`,
  plus `amenitySlotRefusal` and `slotRefusal` (closure, available days, opening hours)
- `functions/index.js` (edited) — callable and trigger share `slotChecks.js`; the trigger
  refuses unusable times, leaves refused slots pending, approves in a transaction; the
  monthly-hours read also selects ISO-string times
- `functions/bookingStatus.js` (edited) — `approvePendingIfFree`: pending check, seat
  count and approval in one transaction
- `functions/bookingTimes.js` (edited) — `usableInterval`: readable and `end > start`
- `functions/monthlyHours.js` (edited) — `monthWindow` reaches 31 days back;
  `legacyStringWindow` for string-typed start times
- `test/slotChecks.test.js` (new), `test/bookingStatus.test.js`, `test/bookingTimes.test.js`,
  `test/monthlyHours.test.js` (edited) — unit tests for the above
- `README.md`, `docs/knowledge/data-flow.md` (edited) — trigger description

## Acceptance
- [ ] A pending desk booking outside the desk's opening hours stays `pending`.
- [ ] A pending desk booking on a day outside the desk's `availableDays` stays `pending`.
- [ ] A pending desk booking touching a Hub closure stays `pending`.
- [ ] A pending desk booking whose times are unreadable or `endTime <= startTime` stays `pending`.
- [ ] Each booking left pending reaches admins through `notifyPendingBookingReview`.
- [ ] The seat count and the `approved` write happen in one Firestore transaction.
- [ ] A failed approval transaction sends the booking to admin review.
- [ ] A booking that starts up to 31 days before a month and runs into it counts toward that month's 40 hours.
- [ ] A booking whose `startTime` is an ISO string counts toward the monthly limit.
- [ ] `checkBookingConflicts` returns the same errors, messages and `slot-unavailable` details as before.
- [ ] An in-hours desk booking with a free seat is still auto-approved.
- [ ] NOT: no new cancellation reason or flow; refused slots are only left pending.
- [ ] NOT: no change to `firestore.rules` or `firestore.indexes.json`.
- [ ] NOT: no change to `checkSlotAvailability` or the MCP booking tools.
- [ ] NOT: no change to the client limit logic in `src/utils/monthlyHours.js`.

## Verify
- `npm test` → all pass, including `test/slotChecks.test.js`
- `cd functions && npm run lint` → exit 0
- `npm run lint && npm run build` → exit 0
- `npm run emulators`, sign in as a member, then with the Firestore emulator UI create a
  `bookings` doc on a desk (`status: pending`, own `memberId`, timestamp times):
  1. Monday 10:00–12:00 hub time → becomes `approved`
  2. Monday 20:00–22:00 → stays `pending`; admins get a `booking_pending_review` notification
  3. Saturday 10:00–12:00 → stays `pending`
  4. 2027-01-01 10:00–12:00 (Hub closure) → stays `pending`
- regression: book a desk through the booking page (auto-approved), book a Fixed Desk plan
  (pending, one admin notice), go over 40 h in a month (cancelled, `monthly-hours-limit`)

## Notes
- Item 2 (monthly limit): with the 24-hour cap in `firestore.rules`, a member-created
  booking can no longer start more than 24 h before a month and still have hours in it, so
  the old one-day margin already covered those. Two gaps remained and are fixed here:
  admin-created or admin-edited bookings have no cap (now read up to 31 days back; a single
  non-plan desk booking longer than that is still missed), and bookings stored with
  ISO-string times were never matched by the timestamp range filter (now read by a second
  query on the same `memberId` + `startTime` index).
- A refused booking stays `pending`, so until an admin acts it still holds a seat in
  availability checks and its hours count toward the member's month.
- Pending bookings already count as occupying a seat, so two simultaneous creates could
  mostly only block each other; the transaction closes the window between the count and
  the approval write. In a transaction all reads come before the write.
- The trigger is unit-tested only through its pure helpers; the wiring needs the emulator walk above.
