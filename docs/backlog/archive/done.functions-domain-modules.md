# Split the Cloud Functions entry point into domain modules
**Phase**: — · **Deps**: —

## Goal
Group deployed handlers by responsibility so contributors can change one domain without navigating the full entry point. Preserve the public functions and their runtime behavior. [Issue #386](https://github.com/sqrDAO/danang-hub-app/issues/386)

## Files
- `functions/index.js` (edited) — set the global region and export deployed handlers.
- `functions/callables.js`, `functions/triggers.js`, `functions/schedulers.js`, `functions/walletAuth.js` (new) — callable, Firestore, scheduled and wallet handlers.
- `functions/notifications.js`, `functions/push.js` (new) — in-app and browser push delivery.
- `functions/bookingAvailability.js` (new) — conflict checks shared by callables, triggers and MCP.
- `functions/firebaseAdmin.js`, `functions/requireAdmin.js` (new) — initialize the shared Admin SDK and check admin membership.
- `functions/mcpEndpoints.js` (new) — expose MCP and OAuth endpoints with lazy SDK loading.
- `functions/docIds.js` (edited) — shared notification subject ID normalization.
- `README.md`, `docs/knowledge/data-flow.md` (edited) — update the directory map and handler references.

## Acceptance
- [ ] The deployed function names match the original entry point.
- [ ] Every endpoint retains its Firebase trigger configuration.
- [ ] Shared helpers remain internal to the deployment.
- [ ] The entry point sets the global region before loading handlers.
- [ ] Existing lazy SDK imports remain lazy.

## Verify
- Compare sorted function names and Firebase endpoint definitions from the original and revised entries.
- Run `npm run lint`, `npm run build`, `npm --prefix functions run lint` and `npm test`.
