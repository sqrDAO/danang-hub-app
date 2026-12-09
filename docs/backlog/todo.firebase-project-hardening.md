# Harden the Firebase project: App Check on callables (#358)
**Phase**: — · **Deps**: —

## Goal
Issue #358 lists seven project-config gaps. This spec covers the code side: the web app sends App Check tokens and callables can enforce them behind a deploy flag. The `VITE_GEMINI_API_KEY` build lines already left CI in #368. Console-only items (password policy, MFA, service-account keys, API keys, Auth domains, referrer restriction, reCAPTCHA key) are owner steps in the PR.

## Files
- `src/services/firebase.js` (edited) — `initializeAppCheck` with `ReCaptchaEnterpriseProvider` when `VITE_APPCHECK_SITE_KEY` is set and emulators are off
- `functions/index.js` (edited) — `enforceAppCheck` global option from boolean param `ENFORCE_APP_CHECK`
- `functions/.env.danang-hub-app` (edited) — `ENFORCE_APP_CHECK=false`
- `firebase.json` (edited) — CSP allows reCAPTCHA Enterprise scripts/frames and the App Check token endpoint
- `.github/workflows/firebase-hosting-merge.yml` (edited) — pass `VITE_APPCHECK_SITE_KEY` to the build
- `.github/workflows/firebase-hosting-pull-request.yml` (edited) — same
- `.env.example`, `README.md` (edited) — document the two new variables and the rollout

## Acceptance
- [ ] With `VITE_APPCHECK_SITE_KEY` set, callable requests carry an `X-Firebase-AppCheck` header.
- [ ] With it unset, or with `VITE_USE_EMULATORS=true`, App Check is not initialized and the app behaves as before.
- [ ] In dev, `VITE_APPCHECK_DEBUG_TOKEN` is used as the App Check debug token when set.
- [ ] Every `onCall` export enforces App Check when `ENFORCE_APP_CHECK=true`.
- [ ] `ENFORCE_APP_CHECK` is `false` in this change.
- [ ] Production CSP allows `https://www.google.com/recaptcha/`, `https://www.gstatic.com/recaptcha/`, `https://recaptcha.google.com/recaptcha/` and `https://content-firebaseappcheck.googleapis.com` where reCAPTCHA needs them.
- [ ] Both hosting builds pass `VITE_APPCHECK_SITE_KEY`.
- [ ] NOT: enforcement on Firestore, Storage or Auth (console toggles, later).
- [ ] NOT: any live console or GCP change from this PR.

## Verify
- `grep -rn GEMINI .github` → no matches
- `npm run lint && npm run build && npm test` → green
- `cd functions && npm run lint` → green
- `node -e` load of `functions/index.js` with `ENFORCE_APP_CHECK=true` → `__endpoint` of a callable still builds (no load error)
- post-deploy (owner): Firebase console → App Check → APIs → Cloud Functions shows verified requests before flipping the flag

## Notes
- Rollout order: register reCAPTCHA Enterprise key → set `VITE_APPCHECK_SITE_KEY` secret → deploy → watch metrics ~1 week → set `ENFORCE_APP_CHECK=true` in a follow-up PR. Enforcing first would break cached PWA clients without tokens.
- `enforceAppCheck` is a global option; the SDK resolves a param expression per `onCall` and ignores it for `onRequest` (MCP/OAuth endpoints are unaffected).
- Revert: set `ENFORCE_APP_CHECK=false` and redeploy functions; unset the secret to stop the client sending tokens.
