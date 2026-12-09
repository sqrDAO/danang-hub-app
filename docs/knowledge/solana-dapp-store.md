# Solana dApp Store release (#324)

How to ship app.danangblockchainhub.com as an Android app on the
[Solana dApp Store](https://docs.solanamobile.com/dapp-store/intro), the app store on
Solana Seeker phones. The app is the same website inside an Android shell. Every web deploy
reaches app users right away; the store only sees a new upload when the shell itself
changes.

Status: not yet published. The publisher identity and key holder still need the
owner's sign-off. Re-check the linked pages before each first-time step, since the
flow has changed before (it used to be Bubblewrap/TWA).

## What is already in the app

- **Wallet sign-in.** On Android, `registerMobileWalletAdapter` in
  `src/services/walletAuth.js` adds the Mobile Wallet Adapter (MWA) to the Solana picker,
  so Seed Vault and other phone wallets sign in through the normal nonce flow and land
  on the same `sol_<addr>` account. See `docs/backlog/archive/done.solana-mobile-wallet-adapter.md`.
- **Inside the shell.** The library skips most in-app WebViews but keeps the
  "Solana Mobile Web Shell" user agent (`isSolanaMobileWebShell` in
  `@solana-mobile/wallet-standard-mobile` 0.7.1), so the picker works inside the store app.
  The docs ask for 0.5.1 or newer.
- **CSP.** `connect-src` already allows `http://localhost ws://localhost:*` for the
  wallet hand-off (`docs/knowledge/csp-rollout.md`).
- **No `assetlinks.json`.** The shell is a WebView, not a Trusted Web Activity, so
  Digital Asset Links are not used
  ([source](https://docs.solanamobile.com/recipes/general/publishing-a-web-app)).

## Keys and who holds them

| Secret | What it is | Lose it and… |
|---|---|---|
| Android keystore + 2 passwords | Signs every APK. One key per app; must differ from any Google Play key. | No update can ever be shipped; a new listing is needed |
| Publisher wallet | Solana wallet that minted the App NFT and signs every release | No release can be submitted for this app |
| Portal account + API key | Login at publish.solanamobile.com; API key for CLI updates | Recoverable through the portal |

Rules:
- Never commit any of them. Keep the keystore outside the repo.
- The release holder keeps the working copy. A backup of the keystore, both
  passwords and the publisher wallet's secret goes in an org-controlled vault the owner
  can reach. Write the vault location here once it exists: **TBD**.
- Use a fresh wallet that is only used for publishing, with a small amount of SOL for
  the NFT mint and release transactions. The docs give no exact amount.

Sources: [build and sign](https://docs.solanamobile.com/dapp-store/build-and-sign-an-apk),
[submit](https://docs.solanamobile.com/dapp-store/submit-new-app).

## 1. Build the APK

Needs JDK 17+ and the Android SDK; `npx solana-mobile@latest doctor` checks both.
Work in a folder **outside** this repo (it holds the keystore).

```bash
npx solana-mobile@latest webshell init dnb-hub \
  --manifest https://app.danangblockchainhub.com/assets/favicon/site.webmanifest \
  --application-id com.danangblockchainhub.app \
  --keystore-path ~/keys/dnb-hub.keystore
npx solana-mobile@latest webshell build dnb-hub
apksigner verify --print-certs dnb-hub/app/build/outputs/apk/release/app-release.apk
```

- The manifest seeds the name ("DNB Hub"), icons and start URL.
- The application id is permanent once the app is created in the portal (it must match
  the portal's Package Name, case-sensitive). Confirm `com.danangblockchainhub.app` with
  the owner before step 3.
- For non-interactive builds set `SOLANA_MOBILE_KEYSTORE_PASSWORD` and
  `SOLANA_MOBILE_KEY_PASSWORD`.
- Release builds only (debug builds are rejected); `arm64-v8a`, ≤ 2 GB.

Source: [webshell CLI](https://docs.solanamobile.com/cli/webshell).

## 2. Check on a device

Install with `npx solana-mobile@latest device install dnb-hub/app/build/outputs/apk/release/app-release.apk`
on a Seeker or an Android emulator with a MWA wallet. Use Chrome remote debugging
(`chrome://inspect`) to see the shell's console.

Device test, 2026-12-08: shell built with `webshell build` (test keystore, never
uploaded) on an Android phone (vivo, not a Seeker). Solflare and an up-to-date Phantom
both signed in through MWA inside the shell and landed on the member account. Two wallet
approvals (connect, then sign) are by design. After the second approval the screen
stays blank for about 6 s, about 4 s of it the `verifyWalletSignature` cold start
([#418](https://github.com/sqrDAO/danang-hub-app/issues/418)). Not yet checked: the
items left unticked below, and Seed Vault on a real Seeker.

- [x] Login → Solana → wallet opens → approve connect and sign → dashboard; same member as on desktop
      (Solflare, Phantom; Seed Vault on a Seeker still to check)
- [ ] Email + password sign-in
- [ ] Google sign-in. **Likely to fail:** Google blocks its sign-in page inside embedded
      WebViews (`disallowed_useragent`), and the app uses `signInWithPopup`
      (`src/contexts/AuthContext.jsx`). If it fails, members use wallet or email in the
      app; decide with the owner before publishing.
- [ ] Book an amenity, cancel it
- [ ] Open an event, register
- [ ] Push opt-in. **Likely unsupported:** Android WebView has no web push. If so, the
      app should show `pushNotificationsUnsupported` rather than an error.
- [ ] Airplane mode → reopen → the offline shell loads
- [ ] Console shows no CSP violations

## 3. First publish (portal)

At [publish.solanamobile.com](https://publish.solanamobile.com):

1. Sign up; create a publisher profile (individual or organization).
2. Identity check: KYC for an individual, KYB for a company. No app can be added until
   it is approved.
3. Connect the publisher wallet.
4. Add the dApp: Package Name = the application id; website
   `https://www.danangblockchainhub.com`; support and contact email; terms
   `https://www.sqrdao.com/terms-and-conditions`; privacy
   `https://www.sqrdao.com/privacy-policy#da-nang-blockchain-hub`
   (same links as `src/utils/legalLinks.js`). Save → approve the App NFT mint.
5. Releases → New Version → upload the APK, write "What's New" → Submit → approve.

Review usually takes 3–4 business days.

### Listing assets

| Asset | Requirement |
|---|---|
| Icon | 512×512, solid background (no transparency) |
| Banner | 1200×600 |
| Screenshots/videos | 4–8; all the same orientation as the first; ≥ 1080 px recommended; images ≤ 3 MB, mp4 ≤ 30 MB |
| App name | ≤ 25 characters |
| Short description | ≤ 50 characters |

The store states no localization requirement; prepare EN and VI text anyway, as the
app ships both. Source: [listing guidelines](https://docs.solanamobile.com/dapp-store/listing-page-guidelines).

## 4. Updates

Only needed when the shell changes (icon, name, store request, library update). Web
changes need no store update.

1. In `dnb-hub/gradle.properties` raise `SOLANA_MOBILE_VERSION_CODE` (must always go up)
   and `SOLANA_MOBILE_VERSION_NAME`, then `webshell build`.
2. Submit from the portal, or with the CLI
   ([source](https://docs.solanamobile.com/dapp-store/publishing-cli)):

```bash
npm install -g @solana-mobile/dapp-store-cli
DAPP_STORE_API_KEY=... dapp-store --apk-file dnb-hub/app/build/outputs/apk/release/app-release.apk \
  --keypair ~/keys/publisher-wallet.json --whats-new "..."
```

Updates are usually reviewed in 1–2 business days.
