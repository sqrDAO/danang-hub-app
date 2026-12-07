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
- `test/walletStandard.test.js` (new) — late and early registration, capability filter, malformed or throwing callbacks, multi-wallet `register`, duplicates

## Acceptance
- [ ] A wallet that dispatches `wallet-standard:register-wallet` after app-ready appears in the list.
- [ ] A wallet that registers in answer to `wallet-standard:app-ready` still appears.
- [ ] A wallet without `solana:` chains is left out.
- [ ] A wallet without `standard:connect` is left out.
- [ ] A wallet without `solana:signMessage` is left out.
- [ ] A `register-wallet` event whose `detail` is not a function is ignored without throwing.
- [ ] A `register-wallet` callback that throws is logged and does not stop other wallets registering.
- [ ] `register` accepts several wallets and returns an unregister function.
- [ ] A wallet object registered twice is listed once.
- [ ] NOT: no change to MWA registration.
- [ ] NOT: no change to the legacy `window.solana` fallback.
- [ ] NOT: no change to sign-in.
- [ ] NOT: no change to the 100 ms discovery window.

## Verify
- `npm test` → exit 0, includes `test/walletStandard.test.js`
- `npm run lint && npm run build` → exit 0
- regression: Android Chrome Solana picker still lists the Mobile Wallet Adapter wallet; a desktop Phantom or Solflare extension still shows in the picker

## Notes
- A wallet should register once, through whichever path it hits first; a `Set` of wallet objects still drops repeats (for example a shim injected twice).
- #352 (clear the cached MWA authorization on sign-out) also edits `walletAuth.js`; this change only touches `discoverSolanaWallets`.
