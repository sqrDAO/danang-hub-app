# Bind wallet sign-in messages to the app, the address and a time window
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 2.

## Goal
The wallet sign-in text named neither the site, the address nor an expiry, and the nonce lived in one overwritable doc per address that was spent before the signature was checked. The server now writes a full sign-in message, stores it under a random id and verifies the signature over its own copy.

## Files
- `functions/walletMessage.js` (new) — pure: message build/parse, domain allowlist, record checks, signature verification
- `functions/index.js` (edited) — wallet section only: `generateWalletNonce` and `verifyWalletSignature` on the new record
- `functions/accountDeletion.js` (edited) — delete a member's nonces by their `uid` field; address-keyed ids kept for docs written before this change
- `src/services/walletAuth.js` (edited) — sign the server's message as returned, send `nonceId` back
- `test/walletMessage.test.js` (new) — unit tests, with real ethers and tweetnacl signatures
- `test/firestore-account-deletion.rules.test.js` (edited) — nonce docs found by `uid`
- `README.md`, `CLAUDE.md`, `docs/knowledge/data-flow.md` (edited) — wallet flow description

## Acceptance
- [ ] `generateWalletNonce` returns `{nonceId, message}` and the client signs `message` unchanged.
- [ ] The EVM message is EIP-4361 text.
- [ ] The Solana message has the same layout with a Solana account line and `Chain ID: mainnet`.
- [ ] The message names the domain, URI, address, chain, nonce, issued-at and expiration time.
- [ ] The domain comes from the request's `Origin` only when it is `app.danangblockchainhub.com`, `danang-hub-app.web.app` or `danang-hub-app.firebaseapp.com` over https.
- [ ] `http://localhost[:port]` and `http://127.0.0.1[:port]` are accepted only when `FUNCTIONS_EMULATOR` is `true`.
- [ ] Any other `Origin` is refused with `permission-denied`.
- [ ] A request with no `Origin` gets the canonical app domain (`APP_URL` when it is on the allowlist).
- [ ] Each nonce is a new `nonces/{nonceId}` doc with a random 32-hex id, written with `create()`.
- [ ] The doc holds `address`, `chain`, `uid`, `nonce`, `domain`, `message`, `createdAt` and `expireAt` (Firestore Timestamp, 5 minutes after issue).
- [ ] `verifyWalletSignature` takes `{nonceId, address, signature, chain}` and verifies over the stored message.
- [ ] A wrong signature, address or chain leaves the nonce doc in place.
- [ ] A valid signature deletes the nonce in a transaction, so a second redeem gets `not-found`.
- [ ] An expired nonce is refused with `deadline-exceeded`.
- [ ] Asking for a nonce deletes that wallet's own expired nonce docs.
- [ ] uids stay `eth_<lowercased addr>` and `sol_<addr>`.
- [ ] NOT: no client-supplied message, domain or URI reaches the signed text.
- [ ] NOT: no request can replace or delete another caller's live nonce.
- [ ] NOT: no per-address cap on live nonces (see Notes).
- [ ] NOT: no `solana:signIn`, no App Check, no new dependency.
- [ ] NOT: no `firestore.rules` match for `nonces` (stays default deny).
- [ ] NOT: no fix for #350 (custom-token IAM) and no support for clients cached from before this change.
- [ ] NOT: Hosting preview channels (`danang-hub-app--<channel>.web.app`) are not on the allowlist.

## Verify
- `npm test` → `test/walletMessage.test.js` passes (format, allowlist, expiry, wrong address, replay, tampered message, real EVM and Solana signatures)
- `npm run lint && npm run build && (cd functions && npm run lint)` → exit 0
- `npm run test:rules` → account deletion removes the member's `nonces` doc and keeps another member's
- `npm run emulators`, sign in with MetaMask and with Phantom at `http://localhost:5000`: the wallet shows the message with `localhost:5000`, the member lands on the dashboard, `nonces` is empty afterwards
- same session: start a sign-in, reject it in the wallet, start again → the second attempt signs in
- regression: Android Mobile Wallet Adapter sign-in (#324), the legacy `window.solana` path, admin account deletion of a wallet member

## Notes
After merge, create a Firestore TTL policy on collection group `nonces`, field `expireAt`. Docs written before this change (`nonces/{address}`, no `expireAt`) are not covered by it and need a one-off delete.

No per-address cap: wallet addresses are free to invent, so a cap bounds nothing an attacker cares about, while refusing or evicting at the cap lets anyone block a known address again. Growth is bounded by the TTL policy and by the cleanup on issue.

The signature is checked before the nonce is consumed; the transaction re-reads the doc, so two concurrent valid redeems still yield one token.

The `Origin` header is forgeable outside a browser. The allowlist does not authenticate the caller; it decides which domain the wallet shows, so a look-alike page can only present a message naming the real app, which EIP-4361-aware wallets flag as a mismatch.

Wallets with a hardware signer that refuse long or multi-line off-chain messages were already affected by the old two-line text.
