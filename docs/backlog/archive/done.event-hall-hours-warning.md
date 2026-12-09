# Event form: warn instead of block outside Event Hall hours
**Phase**: — · **Deps**: event-same-day-time · **Issue**: [#331](https://github.com/sqrDAO/danang-hub-app/issues/331)

## Goal
The event form hard-blocks Event Hall events outside the standard hours (weekdays 18–22, weekends 9–22), and organizers can't fit their events in. Events don't book the hall and every one is reviewed, so turn the hours rule into a warning and flag those events for the admin.

## Files
- `src/utils/eventSpaceHours.js` (edited) — split `validateEventSpaceTime` into `getEventSpaceError` (closure, venue off, closed day) and `getEventSpaceHoursWarning` (hours)
- `test/eventSpaceHours.test.js` (edited) — error/warning split
- `src/components/event/useEventHallCheck.js` (edited) — `dateWarning` beside `dateError`; only the error blocks submit; hours formatted per language
- `src/components/event/EventFormModal.jsx`, `EventFormModal.css` (edited) — show the warning under the time row
- `src/components/event/eventFields.js` (edited) + `test/eventFields.test.js` — `isOutsideHallHours(event, amenities)`
- `src/pages/admin/Events.jsx` (edited) — "Outside usual Event Hall hours" note on pending cards
- `src/components/event/EventCard.css` (edited) — `.ecard-note-warning`
- `src/pages/member/Events.jsx` (edited) — pass `dateWarning`
- `src/locales/en.json`, `src/locales/vi.json` (edited) — one hours warning replaces the four hour errors; reworded hint; admin note
- `README.md`, `docs/knowledge/data-flow.md` (edited) — event hours now warn

## Acceptance
- [ ] An Event Hall event outside the venue's usual hours shows a warning naming that day's hours.
- [ ] The warning's hours use the app language's time format (6:00 PM in EN, 18:00 in VI).
- [ ] The form submits with that warning showing.
- [ ] A Hub closure day still blocks submit.
- [ ] A venue with `isAvailable: false` still blocks submit.
- [ ] A venue's closed day (`availableDays`) still blocks submit.
- [ ] No hours warning shows while a blocking error does.
- [ ] Venue settings still only narrow the policy window, never widen it.
- [ ] Pending admin cards for Event Hall events outside usual hours show "Outside usual Event Hall hours".
- [ ] Events without a Hub venue never warn or show the note.
- [ ] NOT: any change to direct Event Hall bookings (`BookingCalendar`, `checkBookingConflicts`).
- [ ] NOT: any change to the standard hours themselves.

## Verify
- `npm test` → `eventSpaceHours` and `isOutsideHallHours` cases pass
- `npm run lint && npm run build && (cd functions && npm run lint)` → green
- `VITE_SKIP_AUTH=true npm run dev`, member Events → Create, Hub space on: weekday 19:00 – 23:00 → warning naming 6:00 PM – 10:00 PM, submit enabled
- same form: a weekday 10:00 – 11:00 → same warning, submit enabled
- admin Events → Pending: the fixture event (weekday 18:00, 1 h) shows no note; Edit it to 21:00 – 23:00, save → "Outside usual Event Hall hours" (local dev can't upload a banner, so a new event can't be submitted there)
- regression: `BookingCalendar.jsx`, `functions/index.js` and `EVENT_SPACE_AVAILABILITY` untouched, so direct Event Hall bookings keep their hard hours

## Notes
- One warning text covers every hours case: `getVenueWindow` already folds the policy (weekday/weekend) and the venue's own hours into one start–end window.
