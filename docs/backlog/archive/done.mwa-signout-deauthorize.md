# Clear the cached Mobile Wallet Adapter authorization on sign-out
**Phase**: — · **Deps**: —

Issue: #352 (found while reviewing #348, spec `done.solana-mobile-wallet-adapter.md`).

## Goal
`@solana-mobile/wallet-standard-mobile` keeps the wallet authorization in `localStorage` and inside its wallet object, and reuses it on the next `connect()` without asking the wallet. Signing out of the Hub must clear both, so on a shared Android phone the next sign-in asks the wallet to authorize again instead of starting from the previous person's account.

## Files
- `src/services/walletAuth.js` (edited) — remember the Solana wallet used; new `clearMobileWalletAuthorization()` (Android only) disconnects it when it is the Mobile Wallet Adapter, then clears the library's default authorization cache
- `src/contexts/AuthContext.jsx` (edited) — `logout()` starts it after `signOut` without awaiting it, best effort
- `docs/backlog/todo.mwa-signout-deauthorize.md` (new) — this spec

## Acceptance
- [ ] After signing in with the Mobile Wallet Adapter and signing out, the next Solana sign-in opens the wallet to authorize again.
- [ ] The same holds after the app was closed and reopened between sign-in and sign-out (cache only in `localStorage`).
- [ ] The library's cache key `SolanaMobileWalletAdapterDefaultAuthorizationCache` is gone from `localStorage` after sign-out.
- [ ] A failure while clearing (for example the chunk cannot load offline) is logged and does not make `logout()` throw.
- [ ] Desktop and iOS do not download the `solana-mwa` chunk on sign-out.
- [ ] An Android sign-out with no Solana wallet used this page load and no cached authorization does not download the `solana-mwa` chunk.
- [ ] `logout()` resolves without waiting for the `solana-mwa` chunk.
- [ ] A Solana sign-in that fails after the wallet connected (rejected signature, nonce or verify error) clears the cached authorization.
- [ ] NOT: no `standard:disconnect` call on Phantom, Solflare or any other Solana wallet.
- [ ] NOT: no change to the EVM flow, the legacy `window.solana` path, `generateWalletNonce` or `verifyWalletSignature`.
- [ ] NOT: no change to `discoverSolanaWallets` or `registerMobileWalletAdapter` (wallet discovery is #351).
- [ ] NOT: no new dependency and no new user-visible string.

## Verify
- `npm run lint` → exit 0
- `npm run build` → exit 0; `solana-mwa` stays a separate chunk
- `npm test` → all pass
- Node probe with a fake `localStorage` against the pinned library: with a cached authorization `connect()` returns the cached account without a wallet round trip; after `standard:disconnect` the key is gone and `connected` is false
- Android phone with a Mobile Wallet Adapter wallet (needs #350 fixed for production sign-in; a Hosting preview channel or the emulators otherwise):
  1. `/login` → Solana → Mobile Wallet Adapter → approve → signed in
  2. Sign out from the header menu, then Solana again → the wallet opens to authorize (not straight to a signed-in state)
  3. Repeat 1, fully close the browser or PWA, reopen, sign out, Solana again → the wallet opens to authorize
- regression: desktop Phantom sign-in and sign-out still work

## Notes
- `standard:disconnect` on the library's Local wallet clears the cache and its in-memory authorization (`connected` goes false) but does not tell the wallet app to revoke the token; the next `authorize` without a token makes the wallet ask again.
- Disconnecting the remembered wallet covers sign-in and sign-out in one page load. Clearing the cache directly covers a reload in between, where no wallet object holds the state.
- The call starts after `signOut` and is not awaited, so a slow chunk never delays signing out or Header's redirect, and a failed sign-out does not clear the wallet.
- A failed sign-in never reaches sign-out, so `signInWithSolanaWallet` clears on failure too; otherwise a cancelled signature on a shared phone leaves the next person connected to the same account.
