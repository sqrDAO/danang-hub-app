# Pin CI actions and tools
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 7 (first half)

## Goal
The deploy workflows hand the production service-account key to third-party actions and to `firebase-tools` resolved by mutable tag or "latest". Pin all of them, and give the deploy job's GitHub token only the permissions it needs.

## Files
- `.github/workflows/firebase-hosting-merge.yml` (edited) — actions by commit SHA, `firebase-tools@15.25.1`, `permissions`, drop `VITE_GEMINI_API_KEY`
- `.github/workflows/firebase-hosting-pull-request.yml` (edited) — same pins, drop `VITE_GEMINI_API_KEY`
- `.github/workflows/firebase-hosting-pr-cleanup.yml` (edited) — same pins
- `.github/workflows/rules-tests.yml`, `.github/actions/setup-deps/action.yml` (edited) — actions by commit SHA

## Acceptance
- [ ] Every third-party `uses:` names a 40-character commit SHA with the tag in a comment
- [ ] Every `firebase-tools` call, and the hosting action's `firebaseToolsVersion`, is `15.25.1`
- [ ] `build_and_deploy` declares `permissions: checks: write, contents: read`
- [ ] No workflow references `VITE_GEMINI_API_KEY`
- [ ] NOT: no change to which service account or secret each job uses (second half, needs new credentials)

## Verify
- `git grep -n -E "uses: [A-Za-z].*@v[0-9]" -- .github` → no matches
- `git grep -n "firebase-tools" -- .github | grep -v 15.25.1` → comments only
- this PR's own checks → lint, rules tests and the preview deploy pass on the pinned versions
- after merge: the deploy run on `main` succeeds

## Notes
Second half, not in this change: a preview-only service account for PR jobs and the deploy key behind a GitHub Environment limited to `main`. The key stays readable from any same-repo PR branch until then.
