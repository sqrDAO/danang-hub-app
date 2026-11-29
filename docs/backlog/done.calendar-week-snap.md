# Booking calendar: no height snap when changing week
**Phase**: — · **Deps**: —

## Goal
Each week has its own bookings query key, so Prev/Next/Today swap the whole
calendar for a shorter skeleton and the booking modal height snaps. Keep the
previous week on screen while the next one loads, without offering stale cells.

## Files
- `docs/backlog/todo.calendar-week-snap.md` (new) — this spec.
- `src/components/BookingCalendar.jsx` (edited) — keep the previous rows as
  placeholder for the same amenity only; grid, cells and `handleCellSelect`
  disabled while `isPlaceholderData`; `aria-busy` on the grid.

## Acceptance
- [ ] Prev/Next/Today keep the calendar on screen while the new week loads (no skeleton swap).
- [ ] The grid takes no clicks until the new week's bookings have loaded.
- [ ] Time cells cannot be focused or selected with the keyboard while the new week loads.
- [ ] The grid has `aria-busy="true"` while the new week loads.
- [ ] Switching amenity shows the skeleton until that amenity's bookings load.
- [ ] The skeleton still shows on the very first load.
- [ ] NOT: never show a cell as free from another week's rows while it is clickable.
- [ ] NOT: never show one amenity's bookings on another amenity's calendar.
- [ ] NOT: no loading cue beyond the existing dimming.

## Verify
- `npm run lint` → zero warnings.
- `npm run build` → succeeds.
- `npm run dev:skipauth` → open Book Now, click Next, Next, Prev, Today: no
  `.calendar-skeleton` appears and the calendar height stays constant.
- Temporarily add `await new Promise(r => setTimeout(r, 4000))` as the first
  line of `getAmenityBookingRanges` in `src/services/functions.js` (before the
  `LOCAL_DEV_MODE` return; throttling does nothing on local fixtures), then
  `npm run dev:skipauth` → open Book Now, click Next twice, Tab to a cell,
  press Enter: the cell cannot be focused, no selection. Revert the delay.
- admin Assign modal → switch amenity: skeleton shows, no other amenity's bookings.
- regression: admin Assign booking calendar loads and selects a range as before.

## Notes
- The bookings window spans week −7 to +15 days, so the previous rows already
  cover a one-week step; only a far Today jump shows uncovered dates, and the
  grid is disabled then.
