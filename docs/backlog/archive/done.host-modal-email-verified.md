# Host modal shows marked email proof as verified
**Phase**: — · **Deps**: — · **Issue**: #394

## Goal
Since #343 the client trusts email proof only when it carries `verifiedEmailAt`, but the `getEventOrganizer` callable never returns that field, so the member host modal labels every organizer's email "unverified". Make `profileView` return proof only when it is marked (matching #339 server-side too) and include the marker.

## Files
- `functions/eventOrganizer.js` (edited) — `profileView` requires `verifiedEmailAt`, returns it as an ISO string
- `test/eventOrganizer.test.js` (edited) — marked and unmarked proof cases

## Acceptance
- [ ] `profileView` returns `verifiedEmail: null` for matching `verifiedEmail` without `verifiedEmailAt`
- [ ] `profileView` returns `verifiedEmail` and an ISO `verifiedEmailAt` for matching, marked proof
- [ ] `isMemberEmailVerified` is true for the callable's result for marked proof
- [ ] `verifiedEmailAt` is `null` whenever `verifiedEmail` is `null`
- [ ] NOT: change `src/utils/memberEmail.js` or `firestore.rules`

## Verify
- `npm test` → `test/eventOrganizer.test.js` passes
- `cd functions && npm run lint` → green
- `npm run lint && npm run build` → green
- `npm run emulators` → `/member/events`, open the host of an event whose organizer has marked proof → email shows without the unverified badge

## Notes
A Firestore `Timestamp` sent through a callable arrives as `{_seconds, _nanoseconds}`; returning an ISO string keeps the shape plain and matches `createdAt`/`updatedAt`.
