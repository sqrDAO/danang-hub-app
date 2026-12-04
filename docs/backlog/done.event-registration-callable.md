# Move event registration behind a callable
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 3.

## Goal
Members write an event's `attendees` and `waitlist` straight to Firestore, and the rule can
only limit which fields change, not what goes into them. Move the four member actions behind
a callable that acts on the caller's own uid, drop the member update rule, and make the
functions that read those lists tolerate bad data.

## Files
- `functions/eventRegistration.js` (new) — pure decision logic for the callable
- `functions/docIds.js` (new) — `isSafeDocIdPart` (moved from `index.js`) and `toIdList`
- `functions/index.js` (edited) — `updateEventRegistration` callable; `toIdList` in `sendEventReminders`, `autoPromoteWaitlist`, `notifyEventRevisionParticipants`; per-event try/catch in the reminder loop; `userId` check in `createNotificationIfAbsent`
- `functions/waitlist.js` (edited) — `getNewlyPromoted` reads lists through `toIdList`
- `src/services/functions.js` (edited) — `updateEventRegistration` wrapper
- `src/services/events.js` (edited) — the four member actions call the wrapper
- `src/utils/eventRegistrationErrors.js` (new) — refusal reason → toast key
- `src/utils/eventRegistrationAction.js` (edited) — comment only
- `src/pages/member/Events.jsx` (edited) — error toasts name the refusal and reload the lists
- `firestore.rules` (edited) — remove the member update rule in `/events/{eventId}`
- `test/eventRegistration.test.js` (new) — decision logic, `toIdList`, `getNewlyPromoted`
- `test/eventRegistrationErrors.test.js` (new) — toast mapping
- `test/firestore-event-registration.rules.test.js` (new) — members denied, admin allowed
- `test/firestore-event-edit.rules.test.js` (edited) — drop the two tests of the removed rule
- `README.md`, `docs/knowledge/data-flow.md` (edited) — callable, rules row, register bullet

## Acceptance
- [ ] `updateEventRegistration` rejects an unauthenticated call with `unauthenticated`.
- [ ] It accepts `{eventId, action}` with action `register`, `unregister`, `joinWaitlist` or `leaveWaitlist`; anything else is `invalid-argument`.
- [ ] It adds or removes only `request.auth.uid`.
- [ ] It reads the event and writes the change in one transaction.
- [ ] Every action is refused unless the event is `approved` (`not-approved`).
- [ ] Every action is refused once the event has started (`started`).
- [ ] `register` is refused when `attendees` has reached `capacity` (`full`).
- [ ] `register` on an event with no `capacity` always has room.
- [ ] `joinWaitlist` is refused while the event has a free spot (`not-full`).
- [ ] `joinWaitlist` is refused for a registered member (`already-registered`).
- [ ] `register` and `joinWaitlist` need a `members/{uid}` doc; leaving does not.
- [ ] Repeating an action returns `changed: false` and writes nothing.
- [ ] A member's direct write to `attendees` or `waitlist` is denied by the rules.
- [ ] An admin's direct write to `attendees` or `waitlist` is still allowed.
- [ ] One event that throws in `sendEventReminders` does not stop the other events' reminders.
- [ ] A non-array `attendees` or `waitlist` is read as empty by the reminder, promotion and revision-notification paths.
- [ ] `createNotificationIfAbsent` writes nothing for a `userId` that is not a safe id.
- [ ] Local dev mode still registers and waitlists through `localDevStore`.
- [ ] NOT: the callable does not promote from the waitlist (`autoPromoteWaitlist` keeps that).
- [ ] NOT: no new product rule; the checks are the ones the portal applied client-side.
- [ ] NOT: no change to admin `promoteFromWaitlist` or to rules outside `/events/{eventId}`.
- [ ] NOT: no transition rule that keeps old clients writing the lists.

## Verify
- `npm test` → green, including `test/eventRegistration.test.js`
- `npm run test:rules` → green, including `test/firestore-event-registration.rules.test.js`
- `npm run lint && npm run build` → green
- `cd functions && npm run lint` → green
- emulators (`npm run emulators`): as a member, register, unregister, join and leave the
  waitlist on a capacity-1 event; a second member's register on the full event shows "Event Full"
- emulators: open `/member/events?action=register&eventId=<id>` → registered once
- regression: `docs/knowledge/organizer-event-edit-verification.md` M5 (freeze) and M6 (promotion)

## Notes
- Deploy order on merge is rules → functions → Hosting, so between the rules and Hosting steps
  the live client still writes the lists and gets `permission-denied` ("Failed to register.
  Please try again."). A tab or installed PWA on the old build behaves the same until it
  reloads; the service worker calls `skipWaiting()` and navigations are network-first, so the
  next load is the new build. Nothing is written in that state. No compatibility rule is kept.
- The portal checked "not started" (`date > now`), not "not ended"; the callable keeps that.
- Registering while on the waitlist leaves the waitlist entry alone, as the client write did.
- Member profile: the route is gated on a complete profile client-side; the server only
  checks that `members/{uid}` exists, like `getEventOrganizer`.
