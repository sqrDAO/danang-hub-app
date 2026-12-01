# Stop trusting legacy verifiedEmail values (#339)
**Phase**: — · **Deps**: —

## Goal
Member docs written before `firestore.rules` guarded `verifiedEmail` (#243) may hold an address nobody
verified, and the portal labels it verified. Mark proof written under the rule with `verifiedEmailAt`,
trust only marked proof, and ship a script that confirms or clears every unmarked value against Auth.

## Files
- `firestore.rules` (edited) — `verifiedEmailAt` may be kept, cleared, or set to `request.time` only with fresh owner proof
- `src/utils/memberEmail.js` (edited) — `isMemberEmailVerified` requires the marker; `needsMemberEmailSync`
- `src/services/members.js` (edited) — `memberEmailWrite` adds the marker; `syncMemberEmail` re-asserts unmarked proof
- `src/contexts/AuthContext.jsx` (edited) — new profiles write the marker with their proof
- `src/services/localDevFixtures.js` (edited) — verified fixture member carries the marker
- `functions/scripts/check-verified-emails.cjs` (new) — dry-run/`--apply` audit of `verifiedEmail` against Auth
- `test/memberEmail.test.js` (edited) — marker and sync cases
- `test/checkVerifiedEmails.test.js` (new) — script classification cases
- `test/firestore-member-email.rules.test.js` (edited) — marker rule cases
- `README.md`, `docs/knowledge/data-flow.md` (edited) — describe the marker and the script

## Acceptance
- [ ] A member with `verifiedEmail === email` and no `verifiedEmailAt` shows as unverified.
- [ ] A member with `verifiedEmail === email` and `verifiedEmailAt` set shows as verified.
- [ ] An owner whose Auth email is verified gets `verifiedEmailAt` written on profile load when it is missing.
- [ ] An owner with a verified token can set `verifiedEmailAt` to `request.time` with matching proof.
- [ ] An owner whose token is unverified cannot set `verifiedEmailAt` on a legacy `verifiedEmail`.
- [ ] An admin cannot set `verifiedEmailAt` on another member.
- [ ] Any writer allowed to edit a profile can keep or clear `verifiedEmailAt`.
- [ ] The script defaults to a dry run that prints only counts.
- [ ] The script prints no email address or uid.
- [ ] With `--apply`, the script adds the marker where the Auth user is verified for that exact address.
- [ ] With `--apply`, the script clears `verifiedEmail` and the marker where Auth does not confirm it.
- [ ] With `--apply`, the script skips a profile that changed after it was read.
- [ ] The script refuses to run when only one of Firestore and Auth is emulated.
- [ ] NOT: nothing is run against production Firestore or Auth in this change.
- [ ] NOT: no change to who receives system mail (it still reads only verified Auth emails).

## Verify
- `npm run lint && npm run build` → green
- `npm test` → all pass, including `test/memberEmail.test.js` and `test/checkVerifiedEmails.test.js`
- `npm run test:rules` → all pass, including `test/firestore-member-email.rules.test.js`
- `cd functions && npm run lint` → green
- script against emulators (`firebase emulators:exec --only firestore,auth --project demo-danang`) → dry run prints counts, `--apply` fixes seeded docs
- regression: Profile and admin Members still show the verified/unverified label

## Notes
Order: deploy `firestore.rules` (with or before the client), then a human runs the script on production,
dry run first, then `--apply`. Until it runs, members verified since #243 who haven't signed in again show
as unverified, and a legacy doc whose owner wrote a `verifiedEmailAt` before the rules deploy would still
show as verified; the script clears both cases it cannot confirm against Auth.
