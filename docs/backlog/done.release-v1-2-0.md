# Release v1.2.0
**Phase**: — · **Deps**: release-v1-1-0

## Goal
Release v1.2.0 (#354) with member-facing notes for everything merged since v1.1.0. Booking through an AI assistant leads; the merge tags the release.

## Files
- `package.json`, `package-lock.json` (edited) — `version` 1.1.0 → 1.2.0
- `CHANGELOG.md` (edited) — `## v1.2.0` section above v1.1.0

## Acceptance
- [ ] `package.json` `version` is `1.2.0`
- [ ] `package-lock.json` root `version` is `1.2.0`
- [ ] `CHANGELOG.md` has a `## v1.2.0` section above `## v1.1.0`
- [ ] Every PR merged since `v1.1.0` is cited in the section or listed as left out in the PR description
- [ ] The section is signed Th0dium
- [ ] NOT: #346 gets a line (tests only)
- [ ] NOT: #348 or #349 get a line (not merged; next release)
- [ ] NOT: no change to the v1.1.0 or v1.0.0 sections
- [ ] NOT: no git tag pushed by hand

## Verify
- `node -p "require('./package.json').version"` → `1.2.0`
- `awk -v v="v1.2.0" '$0 ~ "^## " v "( |$)" {on=1; next} /^## v/ {on=0} on' CHANGELOG.md` → the v1.2.0 notes only, ending at the signature
- `npm run lint && npm run build` → green
- After merge: `gh release view v1.2.0` → notes match the v1.2.0 section
- After merge: `git ls-remote --tags origin v1.2.0` → points at this PR's merge commit

## Notes
Merge before any other member-visible PR, so the tag lands on exactly the code these notes describe. If it merges after 2026-12-02, update the heading date first.
