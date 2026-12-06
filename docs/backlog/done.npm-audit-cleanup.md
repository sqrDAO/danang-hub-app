# Clear the non-breaking npm audit findings and drop unused packages
**Phase**: — · **Deps**: —

Issue: https://github.com/sqrDAO/danang-hub-app/issues/363

## Goal
Apply every `npm audit` fix that needs no major-version bump in the root app and in
`functions/`, and remove dependencies nothing imports. The findings that only a major
bump (or an out-of-range override) clears stay open for a separate decision.

## Files
- `package.json` (edited) — drop `react-markdown` and `date-fns` (no imports anywhere)
- `package-lock.json` (edited) — `npm audit fix` plus the two removals
- `functions/package.json` (edited) — add `overrides.ws` `>=8.23.0` (GHSA-37g9-w4hg-h9qr)
- `functions/package-lock.json` (edited) — `npm audit fix` plus the `ws` override
- `README.md` (edited) — drop the `date-fns` row from the stack table

## Acceptance
- [x] `npm audit --omit=dev` in `functions/` lists no `ws`, `cross-spawn` or `websocket-driver`
- [x] `npm audit --omit=dev` in the root lists no `websocket-driver`
- [x] `react-markdown` is absent from `package.json` and `package-lock.json`
- [x] `date-fns` is absent from `package.json`, `package-lock.json` and the README stack table
- [x] NOT: `npm audit fix --force`, a `firebase`/`ethers` downgrade, or any direct dependency leaving its declared range
- [x] NOT: a `react-router-dom` or `i18next` major bump (raised on the issue instead)
- [x] NOT: a `@grpc/grpc-js` override (outside firebase's `~1.9.0` pin; raised on the issue instead)

## Verify
- `npm audit --omit=dev` → root 8 → 7 findings (2 moderate, 5 high: only the ones in Notes)
- `cd functions && npm audit --omit=dev` → 10 → 6 moderate (2 critical, 2 high cleared)
- `npm run lint && npm run build && npm test` → exit 0; 638 pass, 0 fail, 23 skipped
- `cd functions && npm run lint` → exit 0
- `cd functions && node -e "require('ethers'); require('firebase-admin'); require('firebase-functions')"` → exits 0
- `npm run test:rules` → 119 pass (no rules change; run to cover the lockfile move)
- `grep -rn "react-markdown\|date-fns" src functions scripts test vite.config.js` → no matches

## Notes
`ws` is only reached through ethers with no `WebSocketProvider`, and the Windows-only
`cross-spawn` advisories never run on Cloud Functions' Linux, so none of these are
reachable; the point is a clean audit so real findings stand out.

Left open, each needing a decision:
- Root `react-router` / `react-router-dom` 6.30.6: patched only in 7.18+ (major).
- Root `i18next` 23.16.8: patched in 26.3.4+ (major).
- Root `@grpc/grpc-js` chain (4 findings): `firebase` pins `~1.9.0`, even in the newest
  `@firebase/firestore`; clears only with an override to `^1.14.0`. Node-only code; the
  browser bundle has no grpc-js.
- `functions/` `google-gax` 5.0.x chain (6 moderate: glob, minimatch, rimraf, gaxios,
  gcp-metadata): 5.0.8 is the newest 5.x; clears only with google-gax 6.
