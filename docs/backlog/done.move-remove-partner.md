# Move removePartner out of functions/schedulers.js
**Phase**: — · **Deps**: —

## Goal
Move the `removePartner` callable and its two helpers from `functions/schedulers.js` to `functions/callables.js`, where the other callables live. Issue #398: a callable in the scheduler file is easy to miss, and the README says `schedulers.js` holds scheduled handlers.

## Files
- `functions/callables.js` (edited) — gains `removePartner`, `detachAndDeletePartner`, `cancelDetachedPartnerDays`
- `functions/schedulers.js` (edited) — loses them, and the imports only they used
- `functions/partnerDesks.js` (edited) — exports `STALE_WRITE_CODES`, the one constant both files need

## Acceptance
- [ ] `removePartner` is exported from `functions/callables.js` and no longer from `functions/schedulers.js`
- [ ] The deploy definition of every exported function is identical before and after (name, region, trigger options)
- [ ] `STALE_WRITE_CODES` is defined once, in `functions/partnerDesks.js`, and imported by both files
- [ ] NOT: any change to the behavior, arguments or return value of `removePartner`, `syncPartnerDesks` or the hourly sweep
- [ ] NOT: new options on `onCall`, because they would change the function's deploy definition

## Verify
- `cd functions && npm run lint` → clean
- `npm test` → passes
- `GCLOUD_PROJECT=danang-hub-app node <script> functions` printing each export's `__endpoints` before and after → `diff` is empty
- regression: `npm run lint && npm run build` at the repo root

## Notes
The exported name and trigger options must stay the same, so the deploy updates the function in place instead of deleting and recreating it, which would need the Cloud Run invoker IAM step again (README → New callable functions).
