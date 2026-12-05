# Wallet sign-in IAM runbook: grant Token Creator on the runtime account only
**Phase**: — · **Deps**: —

Issue: https://github.com/sqrDAO/danang-hub-app/issues/350

## Goal
The README's IAM note for wallet sign-in names the old App Engine service account and grants Token Creator project-wide, which is both wrong and wider than needed. Rewrite it to find the functions' real runtime service account and grant the role on that account itself, so a future service-account change can be fixed from the README alone.

## Files
- `README.md` (edited) — replace the "IAM note for wallet sign-in" block with the lookup, the self-scoped grant, and how to verify

## Acceptance
- [ ] The note looks up the runtime account with `gcloud functions describe verifyWalletSignature --region us-central1`
- [ ] The grant uses `gcloud iam service-accounts add-iam-policy-binding` with the same account as member
- [ ] The note warns against a project-level grant
- [ ] The note names the symptom (`iam.serviceAccounts.signBlob` denied, client `INTERNAL`)
- [ ] NOT: any change to `functions/` or `src/`

## Verify
- `npm run lint` → exit 0
- `npm run build` → exit 0
- `npm test` → exit 0
- manual (owner): wallet sign-in on https://app.danangblockchainhub.com/login loads the dashboard; `firebase functions:log --only verifyWalletSignature` has no new `signBlob` error

## Notes
The grant itself was made on 2026-12-02 by the infra owner on `564657379158-compute@developer.gserviceaccount.com`; this spec only fixes the docs.
