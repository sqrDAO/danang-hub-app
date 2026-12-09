# Gate the production deploy on lint, tests, rules tests and build
**Phase**: — · **Deps**: —

Issue: #420 (the deploy half; required status checks on `main` are set separately).

## Goal
The merge workflow deploys Functions, Firestore rules and Hosting to production without running lint, unit tests or rules tests on the merged commit. Make the deploy job wait for those checks on that commit, so a red commit on `main` never reaches production.

## Files
- `.github/workflows/firebase-hosting-merge.yml` (edited) — new `checks` job (lint app, unit tests, lint Functions) and `rules_tests` job (calls `rules-tests.yml`); `build_and_deploy` gets `needs: [checks, rules_tests]`
- `.github/workflows/rules-tests.yml` (edited) — `workflow_call` trigger replaces the `push: main` trigger, so main runs it once, inside the deploy workflow

## Acceptance
- [ ] On push to `main`, `build_and_deploy` starts only after `checks` and `rules_tests` succeed
- [ ] A failed lint, unit test or rules test on `main` skips every deploy step, Functions included
- [ ] A failed `npm run build` stops `build_and_deploy` before any deploy step (Build runs first, unchanged)
- [ ] `tag_release` still runs only after `build_and_deploy` succeeds
- [ ] PR check names are unchanged: `Lint and unit tests`, `build_and_preview`, `rules_tests`, `Deploy Preview`
- [ ] NOT: changes to deploy steps, secrets, the `production` environment or PR preview deploys
- [ ] NOT: branch protection or repo settings changes

## Verify
- `npx actionlint .github/workflows/*.yml` (or the `rhysd/actionlint` Docker image) → no errors
- PR checks → the four checks above pass, `rules_tests` still runs on the PR
- after merge: the "Deploy to Firebase Hosting on merge" run shows `Lint and unit tests` and `rules_tests / rules_tests` before `build_and_deploy`, and no separate "Firestore rules tests" push run
