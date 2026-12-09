# npm overrides for grpc and workbox glob; firebase-admin 14.6
**Phase**: — · **Deps**: eslint-9-flat-config · **Issue**: #400 (PR 2 of 3)

## Goal
Clear the `npm audit` findings that no direct major bump can clear: `@grpc/grpc-js`
(pinned `~1.9` by `@firebase/firestore`) and `glob`/`minimatch` (pulled by `workbox-build`
7.4), plus the functions' `gaxios`/`rimraf` chain via `firebase-admin` 14.6 (in range).

## Files
- `package.json` (edited) — `overrides`: `@grpc/grpc-js` ^1.14.7; `workbox-build` → `glob` ^15.0.3
- `package-lock.json` (edited) — regenerated
- `functions/package-lock.json` (edited) — `firebase-admin` 14.1.0 → 14.6.0

## Acceptance
- [ ] `npm audit` in the app reports 3 findings (react-router, react-router-dom, i18next), was 12.
- [ ] `cd functions && npm audit` reports 0, was 6.
- [ ] `npm ls @grpc/grpc-js` shows one copy, 1.14.x, with no `invalid` marker.
- [ ] `npm ls glob` under `workbox-build` shows 15.x.
- [ ] `npm run build` writes a service worker whose precache manifest lists `index.html`.
- [ ] `npm run test:rules` passes (Node path of `@firebase/firestore` runs on grpc 1.14).
- [ ] NOT: a change to any direct dependency range in `package.json` or `functions/package.json`.
- [ ] NOT: `react-router-dom` or `i18next` upgrades (PR 3).

## Verify
- `npm audit; (cd functions && npm audit)` → 3 and 0
- `npm ls @grpc/grpc-js glob` → grpc 1.14.7; glob 15.0.3 under workbox-build
- `npm run build && grep -c index.html dist/sw.js` → ≥ 1
- `npm run test:rules` → all pass
- regression: `npm run lint`, `cd functions && npm run lint`, `npm test`

## Notes
- `workbox-build` calls only `globSync(pattern, {cwd, follow, ignore})`, unchanged from glob 11 to 15.
- `firebase-admin` 14.6 moves its own deps across majors (`@google-cloud/storage` 7 → 8,
  `@google-cloud/firestore` 8 → 9). The functions' only direct storage call is
  `bucket.deleteFiles({prefix})` in `functions/accountDeletion.js`, still in storage 8.
  Both need Node ≥ 22; functions run on Node 22.
- Drop each override once its parent ships a fixed range (`@firebase/firestore` off `~1.9`,
  `workbox-build` off `glob` ^11); `npm ls` then shows the override is unneeded.
