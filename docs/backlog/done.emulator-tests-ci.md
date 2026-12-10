# Emulator tests in CI: booking trigger, callables, account deletion, Storage rules
**Phase**: — · **Deps**: — · **Issue**: #423

## Goal
Run the real Cloud Functions for desk auto-approval, the conflict check and account deletion against the Firebase emulators in CI, and test `storage.rules`. These flows were verified only by hand; this PR covers issue steps 1, 2 and 4, and the Playwright booking smoke (step 3) follows in its own PR.

## Files
- `test/helpers/emulators.js` (new) — admin SDK on the emulators, ID tokens, callable client, polling
- `test/functions-booking.emulator.test.js` (new) — `autoApproveDeskBooking` and `checkBookingConflicts`
- `test/functions-account-deletion.emulator.test.js` (new) — `deleteMemberAccount`
- `test/storage.rules.test.js` (new) — `storage.rules`
- `functions/.env.demo-danang` (new) — params for the fake project, so the Functions emulator never prompts
- `package.json` (edited) — `test:rules` also starts the Storage emulator; new `test:emulators`
- `.github/workflows/rules-tests.yml` (edited) — Functions integration step after the rules tests; emulator cache key
- `.github/workflows/firebase-hosting-merge.yml` (edited) — comment only
- `CLAUDE.md`, `README.md` (edited) — name the new command; drop "manual only" for covered flows

## Acceptance
- [ ] A pending single desk booking with a free seat ends `approved`
- [ ] A pending desk booking past the 40-hour month ends `cancelled` with `cancelledReason: monthly-hours-limit`
- [ ] A pending booking on a full single-occupancy desk stays `pending`
- [ ] A pending Fixed Desk plan day stays `pending`
- [ ] A pending desk booking outside the desk's hours stays `pending`
- [ ] `checkBookingConflicts` refuses a closure, an off-hours slot and an unavailable day with `details.reason: slot-unavailable`
- [ ] `checkBookingConflicts` reports `hasConflicts` for an overlap and not for a free slot
- [ ] `checkBookingConflicts` rejects an unauthenticated call
- [ ] `deleteMemberAccount` removes the profile, Auth user, avatar files and per-uid docs
- [ ] `deleteMemberAccount` anonymizes past bookings and cancels upcoming open ones
- [ ] `deleteMemberAccount` refuses a non-admin caller
- [ ] Storage rules: avatar owner-only write, image type and size caps, admin-only amenity writes, deny elsewhere
- [ ] `npm test` skips every emulator test when no emulator runs
- [ ] The deploy on main waits for the new step (it reuses `rules-tests.yml`)
- [ ] NOT: Playwright e2e, wallet sign-in, changes to function or rules code

## Verify
- `npm run test:emulators` → all pass
- `npm run test:rules` → all pass, Storage included
- `npm test` → emulator tests reported as skipped
- `npm run lint && npm run build && (cd functions && npm run lint)` → green

## Notes
- Tests run against the fake `demo-danang` project: no secrets, safe on fork PRs.
- Each test uses its own amenity and member ids, so triggers from one test never touch another.
