# Account deletion that matches the privacy policy
**Phase**: — · **Deps**: —

## Goal
Admin Delete on a member removes their account and personal data, as the sqrdao.com privacy policy promises (#356), instead of only the `members/{uid}` doc. Past bookings stay as anonymous usage history; hosted events keep the host's name.

## Files
- `functions/accountDeletion.js` (new) — `createAccountDeletion(deps)`: the deletion steps, testable against the emulator
- `functions/index.js` (edited) — admin-only `deleteMemberAccount` callable wiring it to Firestore, Storage and Auth
- `functions/bookingNotifications.js` (edited) — `account-deleted` is a silent cancel reason
- `src/services/functions.js`, `src/services/members.js` (edited) — `deleteMember` calls the callable (local dev mode keeps the doc-only delete)
- `src/pages/admin/Members.jsx` (edited) — confirm text says what goes; failure shows a toast
- `src/locales/en.json`, `src/locales/vi.json` (edited) — confirm and error strings
- `test/firestore-account-deletion.rules.test.js` (new) — emulator test of the whole deletion
- `README.md` (edited) — what deletion removes and keeps

## Acceptance
- [ ] Only an admin can call `deleteMemberAccount`; a member gets `permission-denied`
- [ ] An admin cannot delete their own account through it
- [ ] Future pending/approved bookings are cancelled with reason `account-deleted` and send no notice
- [ ] Every booking of the member ends with `memberId: "deleted-member"` and `anonymizedAt` set; amenity, times and status stay
- [ ] The uid is removed from `attendees` and `waitlist` of every event
- [ ] Events the member organized are not deleted or changed
- [ ] OAuth grants, tokens and codes, MCP tokens, the token owner and quota docs of the uid are deleted
- [ ] `push_tokens/{uid}` (with `devices`), push markers, notifications and `importRateLimits/{uid}` are deleted
- [ ] The wallet nonce of an `eth_`/`sol_` uid is deleted
- [ ] Storage files under `members/{uid}/` are deleted
- [ ] `members/{uid}` and the Auth user are deleted, Auth last; a missing Auth user is not an error
- [ ] An `accountDeletions` audit doc records who deleted, when, per-collection counts and a SHA-256 of the uid, never the uid or profile data
- [ ] `accountDeletions` denies all client access
- [ ] NOT: a member-initiated "Delete my account" in Profile (later slice)
- [ ] NOT: deleting or editing hosted events or other members' data

## Verify
- `npm run test:rules` → the account-deletion test passes: after deletion, no doc in the seeded collections holds the uid except organized events
- `npm run lint && npm run build && npm test` → green
- `cd functions && npm run lint` → clean
- regression: `test/bookingCancellationNotice.test.js`, `test/firestore-mcp.rules.test.js`

## Notes
Bookings are cancelled and anonymized in one write, so `notifyBookingApproval` sees `account-deleted` (silent) and never targets the uid. Removing the uid from an event's attendees lets `autoPromoteWaitlist` fill the spot, as when a member leaves.
Deployment adds one callable; per README, check its IAM/invoker setup after the first deploy.
