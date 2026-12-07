# Account deletion that matches the privacy policy
**Phase**: — · **Deps**: —

## Goal
Admin Delete on a member removes their account and personal data, as the sqrdao.com privacy policy promises (#356), instead of only the `members/{uid}` doc. Past bookings stay as anonymous usage history; published events they hosted keep the host's name.

## Files
- `functions/accountDeletion.js` (new) — `createAccountDeletion(deps)`: the deletion steps, testable against the emulator
- `functions/index.js` (edited) — admin-only `deleteMemberAccount` callable wiring it to Firestore, Storage and Auth
- `functions/bookingNotifications.js` (edited) — `account-deleted` is a silent cancel reason
- `src/services/functions.js`, `src/services/members.js` (edited) — `deleteMember` calls the callable (local dev mode keeps the doc-only delete)
- `src/pages/admin/Members.jsx` (edited) — confirm text says what goes; failure shows a toast
- `src/utils/deletedMember.js` (new), `src/pages/admin/Bookings.jsx`, `src/pages/admin/Dashboard.jsx` (edited) — anonymized bookings show "Deleted account"
- `test/deletedMember.test.js` (new) — that label
- `src/locales/en.json`, `src/locales/vi.json` (edited) — confirm and error strings
- `test/firestore-account-deletion.rules.test.js` (new) — emulator test of the whole deletion
- `README.md` (edited) — what deletion removes and keeps

## Acceptance
- [ ] Only an admin can call `deleteMemberAccount`; a member gets `permission-denied`
- [ ] An admin cannot delete their own account through it
- [ ] Future pending/approved bookings are cancelled with reason `account-deleted` and send no notice
- [ ] Every booking of the member ends with `memberId: "deleted-member"` and `anonymizedAt` set; amenity, times and status stay
- [ ] A plan group id holding the uid is rewritten; a synced Partner Desk day (`pd_<uid>_…` id) is deleted
- [ ] The uid is removed from `attendees` and `waitlist` of events that haven't ended; past events keep their lists
- [ ] Hosted events that are or were published are kept unchanged; never-published ones are deleted
- [ ] Admin notifications about the member's bookings and deleted events are deleted
- [ ] Any failed write throws `internal` before the profile, Auth user and audit; a re-run completes
- [ ] Admin Bookings and Dashboard show "Deleted account" for anonymized bookings
- [ ] OAuth grants, tokens and codes, MCP tokens, the token owner and quota docs of the uid are deleted
- [ ] `push_tokens/{uid}` (with `devices`), push markers, notifications and `importRateLimits/{uid}` are deleted
- [ ] The wallet nonce of an `eth_`/`sol_` uid is deleted, under its checksummed id too
- [ ] Storage files under `members/{uid}/` are deleted
- [ ] `members/{uid}` and the Auth user are deleted, Auth last; a missing Auth user is not an error
- [ ] An `accountDeletions` audit doc records who deleted, when, per-collection counts and a SHA-256 of the uid, never the uid or profile data
- [ ] `accountDeletions` denies all client access
- [ ] NOT: a member-initiated "Delete my account" in Profile (later slice)
- [ ] NOT: deleting or editing published hosted events or other members' data

## Verify
- `npm run test:rules` → the account-deletion test passes: after deletion, no seeded doc holds the uid in a field or id except kept hosted events and past event lists, and a failed write leaves the profile and Auth user
- `npm run lint && npm run build && npm test` → green
- `cd functions && npm run lint` → clean
- regression: `test/bookingCancellationNotice.test.js`, `test/firestore-mcp.rules.test.js`

## Notes
Bookings are cancelled and anonymized in one write, so `notifyBookingApproval` sees `account-deleted` (silent) and never targets the uid. Removing the uid from an event's attendees lets `autoPromoteWaitlist` fill the spot, as when a member leaves; past events are skipped because that trigger has no end-time check. `BulkWriter.close()` never rejects, so each write's promise is tracked.
Deployment adds one callable; per README, check its IAM/invoker setup after the first deploy.
