# Refresh stale README facts
**Phase**: — · **Deps**: —

Issue: #374

## Goal
Several README statements no longer match `main`. Fix them so the README describes the current deploy order, functions and layout, without inventing anything.

## Files
- `README.md` (edited) — deploy order, Cloud Functions table, functions/ layout, licence line

## Acceptance
- [ ] The deploy section says functions, then Firestore rules, then hosting, matching `.github/workflows/firebase-hosting-merge.yml`.
- [ ] The Cloud Functions table lists `getAmenityBookingRanges`.
- [ ] Project Structure no longer says `functions/index.js` holds every function.
- [ ] The "License: MIT" section is gone (no LICENSE file exists).
- [ ] NOT: any code change.

## Verify
- `git diff main -- . ':!README.md' ':!docs/backlog'` is empty.
- Read the changed README sections against the workflow file and `functions/index.js` exports.
