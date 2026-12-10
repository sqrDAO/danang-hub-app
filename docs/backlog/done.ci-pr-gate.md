# Build every PR and enforce the lint suppression ratchet in CI
**Phase**: — · **Deps**: gate-deploy-on-checks

Issue: #420 (the PR half; #428 gated the deploy). Making the checks required on `main` is a repo-admin setting, listed in the PR as an owner step.

## Goal
`npm run build` runs only in `build_and_preview`, which forks skip, and nothing stops a PR from adding entries to `eslint-suppressions.json`. Build every PR in the `checks` job and fail CI when any suppression count grows, so the one job the owner marks required proves lint, tests, build and the ratchet.

## Files
- `.github/workflows/firebase-hosting-pull-request.yml` (edited) — `checks` job gains a build step and a suppression-ratchet step, is renamed `Lint, tests and build`; the misleading "merge stays gated" comment is corrected
- `scripts/check-suppressions.mjs` (new) — compares the base branch's `eslint-suppressions.json` with the PR's and exits 1 on any increase
- `test/checkSuppressions.test.js` (new) — unit tests for the comparison

## Acceptance
- [ ] The `checks` job runs `npm run build` on every PR, fork PRs included, with no secrets
- [ ] A PR that raises any count in `eslint-suppressions.json` fails the `checks` job
- [ ] A PR that adds a new file or rule entry to `eslint-suppressions.json` fails the `checks` job
- [ ] A PR that lowers or removes entries passes the ratchet step
- [ ] The comment above `build_and_preview` no longer claims merge is gated
- [ ] NOT: changes to branch protection or repo settings (owner step)
- [ ] NOT: changes to `build_and_preview`, the merge workflow or `rules-tests.yml`

## Verify
- `npm run lint && npm test && npm run build` (no `.env`) → all pass
- `node scripts/check-suppressions.mjs eslint-suppressions.json eslint-suppressions.json` → exit 0
- `npx actionlint .github/workflows/firebase-hosting-pull-request.yml` → no errors
- PR checks → `Lint, tests and build` and `rules_tests` pass

## Notes
`checkout` fetches one commit, so the step fetches the base branch with `--depth=1` before reading its file. The build needs no `VITE_*` values: Vite inlines missing ones as `undefined`, which is fine for a build that is never served.
