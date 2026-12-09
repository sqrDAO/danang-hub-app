# Deleted member's host link
**Phase**: — · **Deps**: — · **Issue**: #395

## Goal
After an admin deletes a member, their published events keep the host's name (privacy policy, `functions/accountDeletion.js`) but the name stays a link to a profile that no longer exists: members get a "try again" toast that can never succeed, admins get a click that does nothing. Show that host's name as plain text instead, and refresh the admin booking caches after a delete so "Deleted account" shows without a reload.

## Files
- `src/pages/member/events/useMemberEventInteractions.js` (edited) — `not-found` from `getEventOrganizer` marks the organizer as gone and shows an info toast; `hostLinkFor(event)` gives the host click handler or nothing
- `src/pages/member/Events.jsx`, `src/pages/member/events/UpcomingEventsSection.jsx`, `src/pages/member/events/PastEventsSection.jsx` (edited) — pass `hostLinkFor(event)` per event
- `src/pages/admin/Events.jsx` (edited) — no host link when the organizer is missing from the loaded member list
- `src/pages/admin/Members.jsx` (edited) — delete also invalidates `bookings`, `memberStats`, `events` and `pendingEvents`
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `toast.hostAccountDeleted`

## Acceptance
- [ ] On `/member/events`, clicking the host of a published event whose organizer was deleted shows the info toast `toast.hostAccountDeleted`, not `toast.hostProfileFailed`
- [ ] After that click, that organizer's name renders as plain text (no button) on every card and in the detail modal for the rest of the visit
- [ ] An event whose `organizerId` is `deleted-member` renders the host name as plain text on member and admin pages, with no click needed
- [ ] On `/admin/events`, once members have loaded, a host missing from the member list renders as plain text
- [ ] The host keeps their `organizerDisplayName` as the shown text
- [ ] Other host lookup failures still show `toast.hostProfileFailed`
- [ ] After deleting a member in admin Members, admin Bookings shows "Deleted account" for their bookings without a reload
- [ ] After deleting a member, admin Events and the Dashboard drop their unpublished events and update registrant counts without a reload
- [ ] NOT: no change to `functions/` or `firestore.rules` (marking events at deletion belongs to #362)

## Verify
- `npm run lint` → 0 problems
- `npm run build` → succeeds
- `npm test` → all pass
- manual (emulators): delete a member who organized an approved event; as another member click the host on `/member/events` → info toast, name turns plain; as admin `/admin/events` → plain name; `/admin/bookings` → "Deleted account" without reload
- regression: host modal still opens for a live organizer on both pages
