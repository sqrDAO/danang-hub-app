# Keep Solana wallets that register after app-ready
**Phase**: — · **Deps**: —

## Goal
Issue [#351](https://github.com/sqrDAO/danang-hub-app/issues/351): `discoverSolanaWallets`
passes `event.detail` of `wallet-standard:register-wallet` straight to `register`, but the
Wallet Standard puts a callback there (`({ register }) => register(wallet)`), so a wallet
that injects after the app's `app-ready` event is silently skipped. Call the callback with
`{ register }` so slow-loading wallets reach the Solana picker.

## Files
- `src/utils/walletStandard.js` (new) — `collectSolanaWallets(target)`: the app-ready dispatch, the `register-wallet` listener and the 100 ms window, moved out of `walletAuth.js` so node can import it (`walletAuth.js` pulls in Firebase, which needs Vite's `import.meta.env`)
- `src/services/walletAuth.js` (edited) — `discoverSolanaWallets` calls `collectSolanaWallets(window)`; MWA registration and the legacy `window.solana` fallback stay here
- `test/walletStandard.test.js` (new) — late registration, early registration, capability filter

## Acceptance
- [ ] A wallet that dispatches `wallet-standard:register-wallet` after app-ready appears in the list.
- [ ] A wallet that registers in answer to `wallet-standard:app-ready` still appears.
- [ ] A wallet without `solana:` chains, `standard:connect` or `solana:signMessage` is still left out.
- [ ] NOT: no change to MWA registration, the legacy `window.solana` fallback, or sign-in.
- [ ] NOT: no change to the 100 ms discovery window.

## Verify
- `npm test` → exit 0, includes `test/walletStandard.test.js`
- `npm run lint && npm run build` → exit 0
- regression: Android Chrome Solana picker still lists the Mobile Wallet Adapter wallet; a desktop Phantom or Solflare extension still shows in the picker

## Notes
- A wallet registers once, through whichever path it hits first, so the two paths do not duplicate entries.
- #352 (clear the cached MWA authorization on sign-out) also edits `walletAuth.js`; this change only touches `discoverSolanaWallets`.
