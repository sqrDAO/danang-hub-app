# Booking smoke test in a real browser (Playwright)
**Phase**: — · **Deps**: emulator-tests-ci · **Issue**: #423

## Goal
One Playwright test drives the member booking flow in Chromium against the Firebase emulators and runs on every PR. It is issue #423 step 3; steps 1, 2 and 4 are in `todo.emulator-tests-ci.md` (#434).

## Files
- `e2e/booking.smoke.spec.js` (new) — the smoke test; seeds a member, two amenities and a pending booking with the admin SDK
- `playwright.config.js` (new) — Chromium, Vite dev server on emulator settings with demo env values
- `.github/workflows/e2e-smoke.yml` (new) — PR-only job with Java, emulator and browser caches
- `functions/.env.demo-danang` (new, same as #434) — params for the fake project, so the Functions emulator never prompts
- `package.json`, `package-lock.json` (edited) — `@playwright/test`, `test:e2e`
- `.gitignore` (edited) — Playwright output
- `eslint.config.js` (edited) — Node globals for `e2e/` and `playwright.config.js`
- `CLAUDE.md`, `README.md` (edited) — name the new command

## Acceptance
- [ ] A seeded member signs in with email and lands in the member area
- [ ] Booking one free slot on a desk shows it `Approved` without a reload
- [ ] Cancelling a pending booking shows it `Cancelled`
- [ ] The test fails when `autoApproveDeskBooking` stops approving
- [ ] The workflow runs on pull requests and needs no secrets
- [ ] NOT: a deploy gate on main
- [ ] NOT: cancelling an approved desk booking (members can cancel only pending ones)
- [ ] NOT: wallet sign-in, visual snapshots, more flows

## Verify
- `npm run test:e2e` → 1 passed
- `npm run lint && npm run build && npm test` → green

## Notes
- The amenities open every day 06:00–22:00 and the test books next week, so it passes on any day and never hits the "today" entry-pass pill.
- The client's emulator ports are fixed (`src/services/firebase.js`), so `test:e2e` needs ports 9099, 8080 and 5001 free.
