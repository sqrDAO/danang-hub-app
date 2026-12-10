# Static checks: knip dead-code ratchet and checkJs for functions/
**Phase**: — · **Deps**: —

Issue: #424

## Goal
Add two cheap deterministic checks to the CI `checks` job: knip for unused files, exports and dependencies across the app and `functions/`, and `tsc` type checking of `functions/` modules through their JSDoc. Both start as a ratchet, so existing findings block no one and new ones fail the PR.

## Files
- `knip.jsonc` (new) — two workspaces (root app + tests, `functions/`), entries, ignored cross-workspace test deps
- `knip-baseline.txt` (new) — the 82 findings that existed when knip was added
- `scripts/knip-ratchet.mjs` (new) — runs knip, fails on findings not in the baseline and on baseline entries that are gone; `--update` rewrites it
- `functions/jsconfig.json` (new) — `checkJs: false`, `strict: false`, `noEmit`; files opt in with `// @ts-check`
- `functions/{bookingAvailability,bookingTimes,monthlyHours,slotChecks,partnerDesks,accountDeletion}.js` (edited) — `// @ts-check`; one `@type` annotation in `accountDeletion.js`
- `functions/migrate-amenities-hours.js`, `functions/migrate-bookings-hours.js` (deleted) — one-off migrations already run (specs archived done); `functions/eslint.config.js` drops their ignores
- `test/{mcp,mcpOauth,mcpQuota,eventOrganizer,firestore-mcp.rules,firestore-account-deletion.rules}.test.js` (edited) — `require('./x')` → `require('../functions/x')`, same file in Node, resolvable by knip
- `package.json`, `functions/package.json` (+ locks) (edited) — `knip` script + dep; `typecheck` script, `typescript`, `@types/node`
- `.github/workflows/firebase-hosting-pull-request.yml`, `.github/workflows/firebase-hosting-merge.yml` (edited) — `checks` job runs both
- `README.md`, `CLAUDE.md` (edited) — the two commands

## Acceptance
- [ ] `npm run knip` exits 0 on this branch
- [ ] A new unused export in `src/` makes `npm run knip` exit 1 and name it
- [ ] A baseline entry that knip no longer reports makes `npm run knip` exit 1
- [ ] `cd functions && npm run typecheck` exits 0 and checks the six `@ts-check` files
- [ ] The `Lint and unit tests` job runs both checks on PRs and on `main`
- [ ] `functions/scripts/*.cjs` and `src/services/projects.js` stay (knip entries: documented admin scripts; kept for planned project linking)
- [ ] NOT: deleting any baseline export (later cleanups shrink the baseline)
- [ ] NOT: a TypeScript migration of the app, or `strict` mode

## Verify
- `npm run knip` → `knip: no new findings (82 in baseline)`
- `echo "export const X = 1" >> src/utils/phone.js && npm run knip` → exit 1 listing `exports src/utils/phone.js X`; revert
- `cd functions && npm run typecheck` → no output, exit 0
- `npm run lint && npm run build && npm test && (cd functions && npm run lint)` → green
- `npm run test:rules` → green (two rules tests changed their require paths)
- regression: PR checks `Lint and unit tests`, `rules_tests`, `build_and_preview` pass

## Notes
- Many baseline exports are test-only or false positives: tests `require()` a whole module and read members from it, which knip does not trace. Before deleting one, grep `test/`.
- New `functions/` modules should start with `// @ts-check`.
