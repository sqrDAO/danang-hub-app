# Event form: pick the end time from a dropdown that shows each duration
**Phase**: — · **Deps**: — · **Issue**: [#330](https://github.com/sqrDAO/danang-hub-app/issues/330)

## Goal
Creators type the event length in minutes (18:30–21:00 means 150). Replace that input with an "End" dropdown whose options read "9:00 PM (2 h 30 min)", so the form takes an end time or a duration in one control and still stores `duration` in minutes.

## Files
- `src/components/event/eventFields.js` (edited) — `getEndTimeOptions`, `getDurationLabel`
- `test/eventFields.test.js` (edited) — options and label cases
- `src/components/event/useEventHallCheck.js` (edited) — `eventStart` state; one `changeEventTime` for start, duration and import
- `src/components/event/EventFormModal.jsx` (edited) — controlled start input + End select, side by side
- `src/components/event/EventImportField.jsx` (edited) — fill start and duration through `changeEventTime`
- `src/components/event/EventDetailModal.jsx` (edited) — duration shown as "2 h 30 min"
- `src/pages/member/Events.jsx`, `src/pages/admin/Events.jsx` (edited) — pass `eventStart`; reset with the edited event's start
- `src/locales/en.json`, `src/locales/vi.json` (edited) — Start/End labels, duration strings

## Acceptance
- [ ] The duration number input is gone; an End `<select name="duration">` sits next to the start input.
- [ ] Options step 15 minutes from the start and label each as "end time (duration)".
- [ ] End times use the app language's event-time format (9:00 PM in EN, 21:00 in VI).
- [ ] Options stop at the last end before midnight on the start's day.
- [ ] With no start chosen, options show durations only, 15 min to 12 h.
- [ ] A new event defaults to 1 h.
- [ ] Changing the start keeps the chosen duration and moves the end.
- [ ] Editing an event whose duration is off the 15-minute grid (e.g. 100) keeps that duration selected.
- [ ] A kept duration whose end passes midnight is labelled with the duration only.
- [ ] A Luma/Meetup/Eventbrite import fills start and duration.
- [ ] The Event Hall hours check re-runs on start, duration and import changes.
- [ ] The event detail modal shows the duration as "2 h 30 min" / "2 giờ 30 phút".
- [ ] Labels read "Start *" / "End *" (EN) and "Bắt đầu *" / "Kết thúc *" (VI).
- [ ] NOT: the list stops at the Event Hall's closing time (an end past it shows the existing hours message; #331 makes it a warning).
- [ ] NOT: any change to stored fields, `eventLifecycle`, MCP or the import function.

## Verify
- `npm test` → new `getEndTimeOptions` / `getDurationLabel` cases pass
- `npm run lint && npm run build && (cd functions && npm run lint)` → green
- `VITE_SKIP_AUTH=true npm run dev`, member Events → Create: start 18:30 → End lists 6:45 PM … 11:45 PM with durations, 7:30 PM (1 h) selected; choose 9:00 PM → "9:00 PM (2 h 30 min)"
- same form: move start to 19:00 → End reads 9:30 PM (2 h 30 min)
- edit the local fixture event (18:30, 90 min) → End shows 8:00 PM (1 h 30 min); its detail shows "1 giờ 30 phút" in VI
- an event with `duration: 100` keeps it: covered by `getEndTimeOptions keeps an off-grid current duration in order`
- import a Luma link → start and End filled from the page
- regression: admin Events create/edit form; Event Hall hours error still blocks 23:00 on a weekday

## Notes
- The start input becomes controlled so the End labels re-render with it. Every time change goes through `changeEventTime`, which passes the new values into `checkEventHall` directly: state set in the same handler isn't readable yet.
- A `<select>` whose value matches no option silently shows the first one, so the current duration is always added to the list.
