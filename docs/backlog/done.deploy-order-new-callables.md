# Deploy functions before rules; let CI publish new callables
**Phase**: — · **Deps**: —

Issue: #372

## Goal
A merge that adds a callable failed the deploy at "set the invoker", after the new Firestore rules were already live and before the site was updated, which broke the feature in production. The job must not publish rules ahead of a failed functions deploy, and a new callable must deploy without an owner step.

## Files
- `.github/workflows/firebase-hosting-merge.yml` (edited) — Functions step before Firestore rules
- `README.md` (edited) — "New callable functions": CI holds the custom role; manual steps kept as fallback

## Acceptance
- [ ] The deploy job runs Functions, then Firestore rules, then Hosting
- [ ] README names the custom role and its two permissions
- [ ] NOT: no broader role (Cloud Run Admin, Functions Admin) on the deploy account
- [ ] NOT: no change to what the PR preview and cleanup jobs do

## Verify
- `gcloud iam roles describe ciFunctionInvokerSetter --project danang-hub-app` → `run.services.getIamPolicy`, `run.services.setIamPolicy`
- `gcloud projects get-iam-policy danang-hub-app` → the role is bound to `firebase-adminsdk-fbsvc`
- after merge: the deploy run on `main` is green with the steps in the new order
- next PR that adds a callable: its first deploy sets the invoker without an owner step

## Notes
The role and its binding were created on 2026-12-04 by the project owner's account. The last Verify line cannot be exercised until a new callable ships.
