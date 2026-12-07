# Pin CI actions and scope the deploy key
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 7

## Goal
The deploy workflows hand the production service-account key to third-party actions and to `firebase-tools` resolved by mutable tag or "latest". Pin all of them, and keep the production key out of reach of pull request branches.

## Files
- `.github/workflows/firebase-hosting-merge.yml` (edited) — actions by commit SHA, `firebase-tools@15.25.1`, `permissions`, `environment: production`, drop `VITE_GEMINI_API_KEY`
- `.github/workflows/firebase-hosting-pull-request.yml` (edited) — same pins, `FIREBASE_SERVICE_ACCOUNT_PREVIEW`, drop `VITE_GEMINI_API_KEY`
- `.github/workflows/firebase-hosting-pr-cleanup.yml` (edited) — same pins, `FIREBASE_SERVICE_ACCOUNT_PREVIEW`
- `.github/workflows/rules-tests.yml`, `.github/actions/setup-deps/action.yml` (edited) — actions by commit SHA

## Acceptance
- [ ] Every third-party `uses:` names a 40-character commit SHA with the tag in a comment
- [ ] Every `firebase-tools` call, and the hosting action's `firebaseToolsVersion`, is `15.25.1`
- [ ] `build_and_deploy` declares `permissions: checks: write, contents: read`
- [ ] No workflow references `VITE_GEMINI_API_KEY`
- [ ] Pull request and cleanup jobs authenticate with `FIREBASE_SERVICE_ACCOUNT_PREVIEW`
- [ ] `build_and_deploy` runs in the `production` environment
- [ ] The repository-level `FIREBASE_SERVICE_ACCOUNT_DANANG_HUB_APP` secret is deleted after the first green deploy

## Verify
- `git grep -n -E "uses: [A-Za-z].*@v[0-9]" -- .github` → no matches
- `git grep -n "firebase-tools" -- .github | grep -v 15.25.1` → comments only
- this PR's own checks → lint, rules tests and the preview deploy pass on the pinned versions
- after merge: the deploy run on `main` succeeds

## Notes
Set up on 2026-12-04, outside the repo:
- Service account `github-preview@danang-hub-app.iam.gserviceaccount.com` with Hosting Admin, Cloud Run Viewer, Cloud Functions Viewer and API Keys Viewer; its key is the repository secret `FIREBASE_SERVICE_ACCOUNT_PREVIEW`.
- GitHub environment `production`, deployable from `main` only, holding a new key of the deploy account as `FIREBASE_SERVICE_ACCOUNT_DANANG_HUB_APP`. An environment secret wins over the repository secret of the same name.
- The old repository-level secret and its January key stay until the first deploy from the environment succeeds, then go.
