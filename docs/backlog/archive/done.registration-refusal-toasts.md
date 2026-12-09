# Clearer toasts for 'not-full' and 'full' registration refusals
**Phase**: — · **Deps**: — · **Issue**: #396

## Goal
Two refusals from the `updateEventRegistration` callable show weak toasts: `not-full` falls back to the generic "Failed to join waitlist", and `full` shows the button label "Event Full". Give both a full-sentence toast so members learn why the action was refused.

## Files
- `src/utils/eventRegistrationErrors.js` (edited) — map `not-full` → `toast.eventHasSpots`, `full` → `toast.eventFull`
- `src/pages/member/events/useMemberEventQueryActions.js` (edited) — register-link redirect uses `toast.eventFull` for its `full` outcome too
- `src/locales/en.json` (edited) — add `toast.eventHasSpots`, `toast.eventFull`
- `src/locales/vi.json` (edited) — same two keys in Vietnamese
- `test/eventRegistrationErrors.test.js` (edited) — cover both reasons

## Acceptance
- [ ] `getRegistrationErrorKey` returns `toast.eventHasSpots` for `details.reason: 'not-full'`
- [ ] `getRegistrationErrorKey` returns `toast.eventFull` for `details.reason: 'full'`
- [ ] The register-link redirect's `full` outcome shows `toast.eventFull`
- [ ] Both keys exist in `src/locales/en.json`
- [ ] Both keys exist in `src/locales/vi.json`
- [ ] NOT: `memberEvents.eventFull` (button label) changes or stops being used by the event card button
- [ ] NOT: any change to the callable in `functions/`

## Verify
- `npm test` → all pass, including the two new reason cases
- `npm run lint && npm run build` → green
- manual: on an event with seats left, trigger Join Waitlist with a stale list → toast reads "This event still has spots. Register instead."
- regression: `started`, `not-approved`, `already-registered`, `not-found` keep their toasts
