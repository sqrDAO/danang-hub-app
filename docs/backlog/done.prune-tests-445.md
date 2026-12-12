# Prune tests that guard no behavior
**Phase**: — · **Deps**: — · **Issue**: #445

## Goal
Remove duplicate, vacuous, and verbatim static-data tests across `test/`, rewrite internal-helper tests against public entrypoints with literal fixtures, and unexport test-only helpers. Every remaining test should fail only when intended behavior regresses.

## Files
- `test/bookingAvailability.property.test.js`, `test/bookingAvailability.test.js`, `test/conflictCheck.test.js`, `test/eventFields.test.js`, `test/eventRegistration.test.js`, `test/localDevMode.test.js`, `test/importedBanner.test.js`, `test/hubClosures.test.js`, `test/firestore-booking-cancel.rules.test.js`, `test/firestore-member-email.rules.test.js`, `test/firestore-member-profile-fields.rules.test.js`, `test/mcpOauth.test.js`, `test/mcp.test.js`, `test/mcpQuota.test.js`, `test/firestore-account-deletion.rules.test.js`, `test/partnerDesks.test.js`, `test/popover.test.js`, `test/memberSince.test.js` (edited) — prune/rewrite tests
- `functions/availabilityDecision.js`, `functions/eventRegistration.js`, `functions/oauth/cimd.js`, `functions/mcpServer.js`, `functions/mcpBookings.js`, `functions/accountDeletion.js`, `src/utils/conflictCheck.js`, `src/components/event/eventFields.js`, `src/utils/localDevMode.js`, `src/utils/importedBanner.js`, `src/utils/popover.js`, `src/utils/memberSince.js` (edited) — unexport test-only helpers and delete dead `resolveLocalDevMode`
- `knip-baseline.txt` (edited) — remove 9 unexported `functions/` entries (82 → 73 entries)

## Acceptance
- [ ] No pruned test file imports test-only internal helpers or derives expected values from production constants
- [ ] `owners cannot write cancelledReason` in `test/firestore-booking-cancel.rules.test.js` seeds `status: 'pending'` so it tests `cancelledReason` rather than approved-booking cancellation
- [ ] NOT: any change to production app behavior

## Verify
- `npm test` → all pass
- `npm run knip -- --update && npm run knip` → exits 0
- `npm run lint && npm run build` → green
- `cd functions && npm run lint && npm run typecheck` → green
- regression: `npm run test:rules` (when Java/emulators available) → all pass
