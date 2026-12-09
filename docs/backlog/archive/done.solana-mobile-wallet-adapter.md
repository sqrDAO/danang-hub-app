# Solana Mobile Wallet Adapter sign-in on Android
**Phase**: — · **Deps**: —

## Goal
Slice 1 of #324: members on Android (Chrome or the installed PWA, including Solana Seeker) can sign in with Seed Vault, Phantom and other installed mobile wallets through the existing Solana picker. It registers the Mobile Wallet Adapter (MWA) as a Wallet Standard wallet, so the same nonce/sign/verify flow lands on the same `sol_<addr>` account.

## Files
- `package.json`, `package-lock.json` (edited) — add `@solana-mobile/wallet-standard-mobile` pinned to `0.7.1` (Apache-2.0)
- `src/services/walletAuth.js` (edited) — on Android, lazy-load the package and call `registerMwa` once before Wallet Standard discovery
- `src/pages/auth/Login.jsx` (edited) — start that registration on mount, so the Solana tap does not wait on the download
- `vite.config.js` (edited) — name the lazy chunk `solana-mwa` and keep it out of the service-worker precache
- `firebase.json` (edited) — CSP `connect-src` adds `http://localhost ws://localhost:*`
- `docs/knowledge/csp-rollout.md` (edited) — record why the loopback sources exist
- `README.md` (edited) — Solana Wallet Login bullet mentions Android mobile wallets

## Acceptance
- [ ] On Android Chrome, the Solana picker lists "Mobile Wallet Adapter" next to any injected wallets.
- [ ] Picking it, approving in the wallet and signing the nonce signs the member in.
- [ ] A wallet address that already signed in on desktop lands on the same `sol_<addr>` member.
- [ ] `registerMwa` runs at most once per page load.
- [ ] If the MWA chunk fails to load, the Solana picker still lists injected wallets.
- [ ] Desktop and iOS do not download the MWA chunk.
- [ ] The MWA code ships in its own lazy chunk, not in the entry chunk.
- [ ] The service worker does not precache the MWA chunk.
- [ ] The package version is pinned exactly (no `^`).
- [ ] NOT: no change to `generateWalletNonce`, `verifyWalletSignature` or uid derivation.
- [ ] NOT: no change to the EVM flow or the legacy `window.solana` fallback.
- [ ] NOT: no TWA/webshell wrapper, `assetlinks.json`, store listing or signing key (later slices of #324).
- [ ] NOT: no CSP source beyond the two loopback entries.

## Verify
- `npm run lint` → exit 0
- `npm run build` → exit 0; `dist/assets/solana-mwa-*.js` exists, the entry `index-*.js` grows by under 1 kB, and the precache entry count is unchanged
- `grep -c solana-mwa dist/sw.js dist/index.html` → 0 for both
- `cd functions && npm run lint` → exit 0
- `npm test` → all pass
- `npm run dev`, desktop Chrome, Login → Solana: same picker as before, Network tab shows no MWA chunk request
- Android phone with a MWA wallet (Hosting preview channel, so the CSP header is sent):
  1. Chrome → `/login` → Solana → picker lists "Mobile Wallet Adapter"
  2. pick it → allow the local-network prompt if Chrome shows one → wallet opens → approve connect
  3. back in Chrome the wallet opens again for the sign request → approve → member dashboard loads
  4. Profile shows the same wallet address and member data as a desktop Phantom sign-in with that key
  5. DevTools (remote debugging) Console shows no CSP violations
  6. repeat 1–3 from the installed PWA
- regression: desktop Phantom and MetaMask sign-in still work

## Notes
- CSP: the library's local association opens `ws://localhost:<random port>/solana-wallet` to the wallet on the same device, and its Local Network Access step calls `fetch("http://localhost")` to raise Chrome's permission prompt. Both are loopback only; nothing leaves the device.
- `registerMwa` itself skips non-Android and in-app WebViews; the Android check before the import only saves the download.
- The first sign-in opens the wallet twice (connect, then sign). The library caches the authorization in `localStorage`, so later sign-ins open it once.
- Firefox for Android opens the wallet through a hidden iframe, which `frame-src` likely blocks. Chrome is the target; Firefox is left unsupported rather than widening `frame-src`.
- Chrome opens an external app only with a recent user gesture. The connect hand-off follows the Solana tap; the sign hand-off follows the nonce call after the user returns from the wallet. Step 3 of the device check proves whether that second hand-off is allowed.
- With one wallet found, Login skips the picker, so on Android a tap on Solana goes straight to MWA. With no wallet app installed, the library shows its own "wallet not found" modal instead of the app's `noSolanaWallet` error.
- The library keeps the wallet authorization in `localStorage`, so after signing out, the next MWA sign-in reuses the same wallet account.
- The library's own modals (loading, local-network help, wallet-not-found) are English-only.
