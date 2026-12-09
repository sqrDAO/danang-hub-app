# Account deletion leaves no uid behind
**Phase**: — · **Deps**: account-deletion · **Issue**: #362 · **Risk**: high (account deletion, sessions)

## Goal
Close the gaps the 2026-12-04 security review found in `deleteMemberAccount` (#362): the uid stays in world-readable events, the audit holds a reversible uid hash, sessions stay live during cleanup, and deleted events' banners stay in Storage. Wallet uids carry the wallet address, so each leftover links the deleted member to it.

## Files
- `functions/accountDeletion.js` (edited) — lock Auth first; scrub ended events and kept hosted events; delete banners of deleted events; drop `uidHash`
- `src/components/event/EventRegistrantsModal.jsx` (edited) — row key is the list position, since several deleted members share one placeholder id
- `test/firestore-account-deletion.rules.test.js` (edited) — cover the new steps
- `README.md` (edited) — what deletion removes and keeps

## Acceptance
- [ ] Before any data is touched, the Auth user is disabled and its refresh tokens are revoked; a missing Auth user is not an error
- [ ] In events that have ended, each `attendees`/`waitlist` entry of the uid becomes `"deleted-member"`; list lengths stay the same
- [ ] The ended-event rewrite carries the read's `lastUpdateTime` precondition, so a concurrent edit fails the run instead of being overwritten
- [ ] Kept hosted events (published or once published) get `organizerId: "deleted-member"`
- [ ] A kept hosted event keeps its `organizerDisplayName`, filled from the profile when missing
- [ ] A kept hosted event's `organizerPhotoURL` is cleared when it contains the uid
- [ ] The `events/banners/` file of each never-published event being deleted is deleted from Storage, before the event doc
- [ ] The `accountDeletions` audit has no `uidHash`
- [ ] After deletion no doc in `events` contains the uid
- [ ] Admin registrants list renders two "Deleted account" rows without a duplicate React key
- [ ] NOT: banners of kept published events, or banners hosted outside `events/banners/` (imported covers)
- [ ] NOT: removing a member from ended events (that would fire `autoPromoteWaitlist` on an event that is over)
- [ ] NOT: a rules-side tombstone to block the ≤1 h left on an already-issued ID token

## Verify
- `npm run test:rules` → `test/firestore-account-deletion.rules.test.js` passes, including the "no event names the uid" sweep
- `npm run lint && npm run build && npm test` → green
- `cd functions && npm run lint` → clean
- regression: `test/firestore-event-registration.rules.test.js`, `test/bookingCancellationNotice.test.js`

## Notes
Decisions (#362 triage): drop `uidHash` rather than HMAC it (nothing reads it; no new secret to manage); accept the ≤1 h ID-token window, since Firestore rules can't see revocation and a per-uid tombstone would keep the uid. Disabling Auth first means a failed run leaves the member locked out until an admin re-runs Delete, which is the admin's intent anyway.
Revert plan: revert the PR and redeploy `deleteMemberAccount`; no data migration, earlier deletions keep their state.
