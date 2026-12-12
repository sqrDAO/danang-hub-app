# Remove dead code and over-exported internals from knip-baseline.txt
**Phase**: — · **Deps**: prune-tests-445 · **Issue**: #446

## Goal
Delete the 6 completely unused functions/constants and 2 duplicate re-exports surfaced in `knip-baseline.txt`, and unexport internal symbols that are only used inside their own file. Update `knip-baseline.txt` so dead-code tracking stays tight.

## Files
- `functions/renewals.js`, `src/services/amenities.js`, `src/services/storage.js`, `src/services/walletAuth.js`, `src/utils/localDevMode.js` (edited) — delete `RENEWAL_REJECTED_REASON`, `getAmenity`, `deleteMemberAvatar`, `uploadMultipleAmenityPhotos`, `formatAddress`, `isLocalDevMode`
- `src/components/LoadingSkeleton.jsx`, `src/components/Toast.jsx` (edited) — drop unused default/named duplicate exports
- `functions/*.js`, `functions/oauth/*.js`, `src/**/*.js` (edited) — unexport ~40+ internal-only symbols listed in `knip-baseline.txt`
- `knip-baseline.txt` (edited) — regenerate via `npm run knip -- --update`

## Acceptance
- [ ] All 6 unused symbols and 2 duplicate re-exports are removed
- [ ] `src/services/projects.js` remains intact (kept per `knip.jsonc`)
- [ ] NOT: removing exports still imported by `test/**/*.test.js`

## Verify
- `npm run knip` → exits 0 with minimal/empty `knip-baseline.txt`
- `npm test && npm run lint && npm run build` → green
- `cd functions && npm run lint && npm run typecheck` → green
