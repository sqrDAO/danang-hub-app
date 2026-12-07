# Event form: one date, a start time and an end time
**Phase**: — · **Deps**: — · **Issue**: [#330](https://github.com/sqrDAO/danang-hub-app/issues/330)

## Goal
Creators type the event length in minutes (18:30–21:00 means 150). Hub events are same-day, so the form takes one row, `[date] [start] – [end]`, like Google Calendar, and still stores `date` + `duration` in minutes.

## Files
- `src/components/event/eventFields.js` (edited) — `readEventTime`, `getEndTimeValue`; payload duration from the times
- `test/eventFields.test.js` (edited) — time helper cases
- `src/components/event/useEventHallCheck.js` (edited) — `changeEventTime`, `fillEventTime`; end-before-start error
- `src/components/event/EventFormModal.jsx`, `EventFormModal.css` (edited) — the time row
- `src/components/event/EventImportField.jsx` (edited) — fill the time row through `fillEventTime`
- `src/pages/member/Events.jsx`, `src/pages/admin/Events.jsx` (edited) — read the start from the time row
- `src/locales/en.json`, `src/locales/vi.json` (edited) — input labels, end-before-start error

## Acceptance
- [ ] The datetime input and the minutes input are gone; one row holds a date input, a start time input and an end time input.
- [ ] On a phone-width screen the date takes its own line above the two times.
- [ ] The saved `duration` is end minus start, in minutes.
- [ ] Picking a start on a new event fills the end 1 h later.
- [ ] Moving the start moves the end, keeping the gap.
- [ ] An end at or before the start shows "End time must be after the start time." and disables submit.
- [ ] An end less than 15 minutes after the start shows "The event must last at least 15 minutes." and disables submit (`editOwnEvent` rejects shorter events).
- [ ] Editing an event shows its date, start and end.
- [ ] A Luma/Meetup/Eventbrite import fills the date, start and end.
- [ ] The Event Hall hours check still runs on every time change.
- [ ] NOT: a second date input, or events past midnight.
- [ ] NOT: any change to stored fields, `eventLifecycle`, MCP or the import function.

## Verify
- `npm test` → `readEventTime` / `getEndTimeValue` cases pass
- `npm run lint && npm run build && (cd functions && npm run lint)` → green
- `VITE_SKIP_AUTH=true npm run dev`, member Events → Create: pick a date, start 18:30 → end 19:30; set end 21:00, move start to 19:00 → end 21:30
- same form: end 18:00 with start 19:00 → error shown, submit disabled
- same form: start 18:00, end 18:10 → 15-minute error shown, submit disabled
- admin Events → edit the fixture event → its date, start and end shown; save keeps the duration
- regression: Event Hall hours error still blocks a weekday 23:00 end; event detail still shows start – end

## Notes
- Only the gap lives in the hook (a ref, not rendered); the three inputs stay uncontrolled and are read with `FormData`.
- No `step` on the time inputs: an off-step value would block native form validation on older events.
