# Solana dApp Store release guide
**Phase**: — · **Deps**: solana-mobile-wallet-adapter

## Goal
Slice 2 of #324: a step-by-step guide for wrapping app.danangblockchainhub.com as an Android app and publishing it on the Solana dApp Store. Slice 1 (`done.solana-mobile-wallet-adapter.md`) shipped Seed Vault sign-in; this slice covers packaging, keys, listing and device checks so the release holder can do the first publish.

## Files
- `docs/knowledge/solana-dapp-store.md` (new) — release guide: webshell build, signing key and publisher wallet custody, portal submission, listing assets, device checklist, updates
- `docs/knowledge/README.md` (edited) — index row for the guide

## Acceptance
- [ ] The guide follows the current Solana Mobile flow (`solana-mobile webshell` CLI and publish.solanamobile.com), with a source link per section.
- [ ] The guide states that the webshell is a WebView, not a TWA, so no `assetlinks.json` is needed.
- [ ] The guide records that `@solana-mobile/wallet-standard-mobile` 0.7.1 registers MWA inside the webshell (user agent "Solana Mobile Web Shell").
- [ ] The guide lists where the signing key, its passwords and the publisher wallet are kept, plus an org-held backup.
- [ ] The guide's device checklist covers wallet sign-in, Google sign-in, email sign-in, booking, events, push and offline reload.
- [ ] The guide flags Google sign-in and web push as likely to fail inside a WebView until checked on a device.
- [ ] NOT: no app code, `firebase.json` or dependency change.
- [ ] NOT: no keys, keystores or wallet files committed.
- [ ] NOT: no README feature-list change until the app is listed.

## Verify
- `npm run lint` → exit 0
- `npm run build` → exit 0
- `npm test` → all pass
- `git diff --name-only origin/main` → only the two docs files and this spec
- each link in the guide opens the page it names

## Notes
- No `assetlinks.json` is in the repo. Production `/.well-known/assetlinks.json` answers `[]` with `no-store` and `noindex` and no CSP: that is Firebase Hosting's auto-generated app association file (`appAssociation` defaults to `AUTO`), not ours. A `public/.well-known/` file would not deploy, since `hosting.ignore` lists `**/.*` (same finding as #411); serving one would need a rewrite to a non-dot path. Only relevant if the app later moves to a TWA.
- Device test 2026-12-08 found a ~6 s blank screen after wallet approval from the `verifyWalletSignature` cold start: #418.
- Done-when items left for later: listed in the store, device checks passed, README feature list updated.
