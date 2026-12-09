# Upgrade eslint 8 → 9 (flat config) in app and functions
**Phase**: — · **Deps**: — · **Issue**: #400 (PR 1 of 3)

## Goal
Move the app and `functions/` from eslint 8 to eslint 9 and its flat config, clearing
the eslint-tree `npm audit` findings (app 16 → 12, functions 9 → 6). Lint behavior stays
as close to eslint 8 as eslint 9 allows, and every difference is recorded below.

## Files
- `eslint.config.js` (new) — app flat config; replaces `.eslintrc.cjs`
- `.eslintrc.cjs` (deleted)
- `eslint-suppressions.json` (new) — the 21 `complexity` violations eslint 9's counting surfaced in 16 existing files
- `package.json` (edited) — `eslint` ^9, `@eslint/js`, `globals`, `eslint-plugin-react-hooks` ^5.2; lint script drops `--ext`
- `package-lock.json` (edited) — regenerated
- `functions/eslint.config.js` (new) — flat config with the `eslint-config-google` rules inlined
- `functions/.eslintrc.js` (deleted)
- `functions/.eslintignore` (deleted) — its two entries move into `ignores`
- `functions/package.json` (edited) — `eslint` ^9, `@eslint/js`, `globals`, `eslint-plugin-jsdoc`; drop `eslint-config-google`
- `functions/package-lock.json` (edited) — regenerated
- `CLAUDE.md` (edited) — caps live in `eslint.config.js`; suppressions file rule

## Acceptance
- [ ] `npm run lint` passes on unchanged app code.
- [ ] `cd functions && npm run lint` passes on unchanged functions code.
- [ ] Every React, hooks, react-refresh and cap rule for `src/App.jsx` matches the eslint 8 baseline.
- [ ] Every Google and repo rule for `functions/index.js` matches the eslint 8 baseline, except `valid-jsdoc`.
- [ ] `jsdoc/require-jsdoc` fails an undocumented function in `functions/`.
- [ ] A probe file in `src/` fails on each of complexity, max-statements, max-params, max-depth, max-nested-callbacks and the `invalidateQueries` guard.
- [ ] A new complexity violation in a file listed in `eslint-suppressions.json` fails lint.
- [ ] A suppression that no longer occurs fails lint until pruned.
- [ ] The lint script still runs with `--max-warnings 0` and `--report-unused-disable-directives`.
- [ ] App `npm audit` no longer lists `eslint`, `file-entry-cache`, `flat-cache` or `rimraf`.
- [ ] Functions `npm audit` no longer lists `eslint`, `file-entry-cache` or `flat-cache`.
- [ ] NOT: eslint 10 (`eslint-plugin-react` 7.37.5 peers `eslint ^9.7`; `npm ci` refuses without repo-wide `legacy-peer-deps`).
- [ ] NOT: `eslint-plugin-react-hooks` 7 (adds React Compiler rules).
- [ ] NOT: any change to shipped app or functions code.

## Verify
- `npm run lint` → exit 0
- `cd functions && npm run lint` → exit 0
- `npx eslint --print-config src/App.jsx` → rules diffed against the eslint 8 baseline, differences only as in Notes
- `npx eslint src/__probe__.jsx` (temporary file, deleted afterwards) → one error per cap
- `npm audit` → 12 (6 high, 6 moderate); `cd functions && npm audit` → 6 moderate
- regression: `npm run build` → green; `npm test` → 655 pass, 0 fail, 23 skipped (emulator)

## Notes
- eslint 9 counts `?.`, `??` and default values toward `complexity`. That pushed 21
  unchanged functions past 10. They are recorded in `eslint-suppressions.json` (eslint 9.24+
  bulk suppressions) instead of raising the cap; refactoring them is follow-up work.
- eslint 9 defaults `no-unused-vars` to `caughtErrors: "all"`; both configs set `"none"`
  to keep eslint 8 behavior.
- eslint 9's `recommended` set drops `no-extra-semi`, `no-inner-declarations`,
  `no-mixed-spaces-and-tabs` and `no-new-symbol`, and adds `no-constant-binary-expression`,
  `no-empty-static-block`, `no-new-native-nonconstructor` and `no-unused-private-class-members`.
- `valid-jsdoc` / `require-jsdoc` were removed from eslint 9 core. `require-jsdoc` returns
  through `eslint-plugin-jsdoc` with Google's options. `valid-jsdoc`'s shape checks are dropped.
- eslint 9 lints `.mjs`/`.cjs` by default. The app now also lints `eslint.config.js` and
  `scripts/build-emulator-hosting.mjs`, which pass. Functions ignores `**/*.cjs` to keep eslint 8's scope.
- PRs 2 (overrides + `firebase-admin` 14.5.1) and 3 (react-router 7 + i18next 26) follow
  on their own branches.
