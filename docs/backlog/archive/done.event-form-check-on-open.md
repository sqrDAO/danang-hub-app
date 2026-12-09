# Event form: check times when the form opens, plus hours-warning gaps
**Phase**: — · **Deps**: event-hall-hours-warning · **Issue**: [#335](https://github.com/sqrDAO/danang-hub-app/issues/335)

## Goal
The event form checks times only after a field changes, so an existing event that already breaks a rule opens with no error or warning, and re-ticking "Hub space" checks against the Hub-wide hours instead of the venue's. Check whenever the form opens or the venue fields appear, and close the smaller hours-warning gaps from #335.

## Files
- `src/components/event/eventFields.js` (edited) — pure `getEventTimeIssues(time, linked, amenity)` (moved from the hook), `formatHour` (fractional hours) and `getFormDuration` (length capped at one day)
- `src/components/event/useEventHallCheck.js` (edited) — `checkEventHall` is a memoized callback; issues stored as keys and translated on render
- `src/components/event/EventFormModal.jsx` (edited) — re-check when the form opens, "Hub space" toggles or venues load; an end time for events of a day or more that the check flags
- `src/pages/admin/Events.jsx`, `src/pages/member/Events.jsx` (edited) — one `amenities` array while venues load
- `src/utils/eventSpaceHours.js` (edited) — a venue with no usual hours that day gets its own warning
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `noHoursWarning`
- `test/eventFields.test.js`, `test/eventSpaceHours.test.js` (edited) — new cases
- `docs/knowledge/data-flow.md` (edited) — the no-hours warning

## Acceptance
- [ ] Editing an Event Hall event outside usual hours shows the hours warning as soon as the form opens.
- [ ] Editing a legacy event that crosses midnight shows "End time must be after the start time." as soon as the form opens.
- [ ] Editing a legacy event of a day or more (e.g. duration 1500) shows "End time must be after the start time." as soon as the form opens.
- [ ] Moving the start of a legacy event of a day or more keeps that error instead of wrapping to a valid short event (unit-tested).
- [ ] Unticking then re-ticking "Hub space" checks against the selected venue's hours, not the Hub-wide hours.
- [ ] Unticking then re-ticking "Hub space" shows the venue closed-day error without another change.
- [ ] The error and warning text follow the current app language.
- [ ] A venue whose usual hours that day are empty (end before start) warns "no usual event hours that day" instead of an inverted range.
- [ ] A fractional hour formats with its minutes (18.5 → 6:30 PM).
- [ ] A time error suppresses the hours warning (unit-tested).
- [ ] An hours warning alone does not make the check fail (unit-tested).
- [ ] NOT: any change to the usual hours themselves.
- [ ] NOT: any change to which rules block submit.
- [ ] NOT: any change to direct Event Hall bookings.

## Verify
- `npm test` → new `getEventTimeIssues`, `formatHour` and no-hours cases pass
- `npm run lint && npm run build` → green
- `VITE_SKIP_AUTH=true npm run dev`, admin Events → Pending: Edit the fixture event, change it to 21:00 – 23:00, save; Edit it again → warning shows on open
- same form: untick and re-tick "Hub space" → warning still shows
- regression: create a new event with Hub space on → no error or warning until a date and times are entered

## Notes
- Opening, toggling and venue loading all re-check through one effect in `EventFormModal`, after the venue select has mounted. It depends on `checkEventHall`, whose identity changes with `linkAmenity` and `amenities`, so the pages must pass the same `amenities` array between renders (a `data: amenities = []` default would re-check on every render).
- Known, not fixed here: an import captures `fillEventTime` before its fetch, so venues loading during the import are not used for that one check.
