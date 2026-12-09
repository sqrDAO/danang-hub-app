# Remove the retired oauthConsent callable stub
**Phase**: — · **Deps**: — · **Issue**: [#320](https://github.com/sqrDAO/danang-hub-app/issues/320)

## Goal
`functions/index.js` still exports `oauthConsent`, a stub that only throws `failed-precondition`, so every functions deploy recreates it after an owner deletes it. Drop the export and the references to it, now that consent runs through `/oauth/consent-action` on `oauth`.

## Files
- `functions/index.js` (edited) — remove the `oauthConsent` export and its comment
- `README.md` (edited) — remove the `oauthConsent` row from the Cloud Functions table
- `docs/knowledge/mcp-booking.md` (edited) — say the callable is gone instead of kept as a stub
- `firestore.rules` (edited) — comment only: the OAuth collections are used by `oauth` alone

## Acceptance
- [ ] `functions/index.js` has no `oauthConsent` export.
- [ ] README's Cloud Functions table has no `oauthConsent` row.
- [ ] No file outside `docs/backlog/` and `docs/knowledge/mcp-oauth-design.md` (historical rollout plan) describes `oauthConsent` as a live function.
- [ ] NOT: changes to `oauthConsentDeps`, `src/services/mcpTokens.js` `oauthConsent()` or `src/utils/oauthConsent.js`, which belong to the `/oauth/consent-action` flow.
- [ ] NOT: rule logic changes in `firestore.rules`.

## Verify
- `cd functions && npm run lint` → passes
- `npm run lint && npm run build && npm test` → all green
- `npm run test:rules` → passes (comment-only rules change)
- `git grep -n "exports.oauthConsent"` → no output
- regression: after deploy, the `/oauth/consent` page approves a new MCP client sign-in

## Notes
Rollout order (owner): run `firebase functions:delete oauthConsent --region us-central1`, then merge this PR before any other deploy. Merging while the function is still live fails the non-interactive CI deploy (it refuses to delete functions); another deploy in between recreates the stub.
