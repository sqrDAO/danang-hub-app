# Event organizer profile for members
**Phase**: — · **Deps**: — · **Issue**: #328

## Goal
The owner decided in #328 that event organizers' names and profiles are visible to members, with every field the host modal shows, email and phone included. Today the member host modal reads `members/{organizerId}`, which `firestore.rules` denies to non-admins, so it silently does nothing; serve the organizer's profile through a callable scoped to events instead, and keep `members` closed.

## Files
- `functions/eventOrganizer.js` (new) — `getEventOrganizerProfile(db, uid, eventId)`: access check and field allowlist
- `functions/index.js` (edited) — `getEventOrganizer` callable
- `src/services/functions.js` (edited) — `getEventOrganizer(eventId)` client wrapper, local dev mode included
- `src/components/event/OrganizerName.jsx` (edited) — `onShowHost` receives the event, not its `organizerId`
- `src/pages/member/Events.jsx` (edited) — host modal loads through `getEventOrganizer`; a failure shows a toast
- `src/pages/admin/Events.jsx` (edited) — follows the `onShowHost(event)` signature
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `toast.hostProfileFailed`
- `test/eventOrganizer.test.js` (new) — callable logic against the in-memory store
- `test/firestore-member-profile-fields.rules.test.js` (edited) — members still cannot read another member's doc
- `README.md` (edited) — Cloud Functions table row

## Acceptance
- [ ] A signed-in member who opens the host of an approved event sees the organizer's display name
- [ ] The returned profile holds exactly `id`, `displayName`, `photoURL`, `membershipType`, `jobTitle`, `company`, `bio`, `linkedIn`, `website`, `email`, `verifiedEmail`, `phone`
- [ ] `verifiedEmail` is returned only when it equals the current `email`
- [ ] An unauthenticated call is rejected with `unauthenticated`
- [ ] A caller without a `members` doc is rejected with `permission-denied`
- [ ] The host of a pending or rejected event is refused to members other than its organizer
- [ ] Admins can load the host of an event in any status
- [ ] An organizer can load their own profile from their pending event
- [ ] An unknown event or a deleted organizer returns `not-found`
- [ ] A failed host lookup on `/member/events` shows an error toast
- [ ] The MCP `list_upcoming_events` tool still returns the organizer's display name for events without `organizerDisplayName`
- [ ] NOT: `firestore.rules` lets a member read another member's `members` doc
- [ ] NOT: the callable returns any other member field (`gender`, `partnerId`, wallet address, push or notification settings)
- [ ] NOT: backfill `organizerDisplayName` onto older events (cards still fall back to `organizerId`)

## Verify
- `npm test` → `test/eventOrganizer.test.js` and `test/mcp.test.js` pass
- `npm run test:rules` → member-profile-fields rules tests pass
- `npm run lint && npm run build` and `cd functions && npm run lint` → green
- `npm run dev:skipauth` (local dev mode) → `/member/events`, click a host name → profile modal opens
- regression: `/admin/events` host name still opens the admin host modal

## Notes
Scoping by event, not by member ID, keeps the callable from becoming a member directory: a profile is only reachable through an approved event that person organizes. Events are world-readable (`firestore.rules` `match /events`), so `organizerId` is already public; the profile is not.
