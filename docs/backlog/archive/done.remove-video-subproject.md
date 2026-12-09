# Remove unused Remotion video/ subproject
**Phase**: — · **Deps**: — · **Issue**: #385

## Goal
Remove the standalone Remotion TypeScript walkthrough subproject under `video/` (22 tracked files, lockfile, audio, and screenshots) along with its ignore entries so the repository stays focused on the React/Firebase portal.

## Files
- `video/**` (deleted) — standalone Remotion walkthrough subproject
- `.eslintrc.cjs` (edited) — drop `video` from `ignorePatterns` and its comment
- `.gitignore` (edited) — drop `video/output.mp4`, `video/output-hq.mp4`, `video/build`

## Acceptance
- [ ] `video/` is completely removed from git tracking and no active config or source file references `video/`.
- [ ] `npm run lint`, `npm run build`, and `npm test` all pass with zero warnings/errors.
- [ ] NOT: Do not modify `src/`, `functions/`, `firestore.rules`, or `CHANGELOG.md`.

## Verify
- `npm run lint && npm run build && npm test` → green with zero warnings/errors
- `git grep "video/" -- ':!docs/backlog/*' ':!CHANGELOG.md'` → no matches
