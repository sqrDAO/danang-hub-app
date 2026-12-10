# Wallet sign-in: progress state and function warm-up
**Phase**: — · **Deps**: —

Issue: #418

## Goal
After the second wallet approval, wallet sign-in waits ~6 s on a page that looks idle, ~4 s of it the `verifyWalletSignature` cold start. Show a "Signing you in…" status for the whole wallet flow, and boot both wallet functions when a wallet button is tapped so the cold start overlaps the wallet approvals.

## Files
- `functions/walletAuth.js` (edited) — `generateWalletNonce` and `verifyWalletSignature` return `{}` at once for `{warmup: true}`
- `src/services/walletAuth.js` (edited) — `warmWalletSignIn()` fires both warm-up calls, errors ignored
- `src/pages/auth/login/useWalletLogin.js` (edited) — warm on a wallet button tap; track `walletSigningIn`
- `src/pages/auth/login/WalletAuthSection.jsx` (edited) — status row in place of the wallet buttons while signing in
- `src/pages/auth/Login.jsx` (edited) — pass `walletSigningIn` through
- `src/pages/auth/Login.css` (edited) — status row style
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `auth.walletSigningIn`

## Acceptance
- [ ] A tap on Ethereum or Solana that opens a picker or starts sign-in sends one `{warmup: true}` call to each wallet function
- [ ] A warm-up call reads and writes no Firestore document and returns no token
- [ ] From wallet pick to sign-in end, the wallet buttons are replaced by a spinner and "Signing you in…" (`role="status"`)
- [ ] A failed or rejected wallet sign-in shows the existing error, not the status row
- [ ] Email and Google sign-in never show the wallet status row
- [ ] NOT: `minInstances` or any other always-on cost (owner decision on #418)

## Verify
- `npm run lint && npm run build && npm test` → green
- `cd functions && npm run lint` → green
- `npm run dev`, tap Solana or Ethereum → Network shows `generateWalletNonce` and `verifyWalletSignature` warm-up requests; picking a wallet shows the status row until the redirect
- regression: reject the signature in the wallet → error row appears, dismiss brings the buttons back
- after deploy: phone sign-in (Solflare via MWA) waits ≲ 2 s after the second approval

## Notes
Before the functions deploy, a warm-up call gets `invalid-argument` from the old code; it still boots the instance, and the client ignores the error.
