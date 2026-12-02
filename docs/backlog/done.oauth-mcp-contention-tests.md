# Test OAuth token and MCP booking transactions under contention
**Phase**: — · **Deps**: —

Issue: [#329](https://github.com/sqrDAO/danang-hub-app/issues/329)

## Goal
The in-memory store behind `test/mcp.test.js` and `test/mcpOauth.test.js` runs transactions one at a time, so single-use codes, refresh rotation, consent and the MCP daily cap are never tested under real contention. Add emulator tests that race the real handlers against Firestore.

## Files
- `test/firestore-mcp.rules.test.js` (edited) — new emulator contention tests next to the existing MCP ones

## Acceptance
- [ ] Two concurrent exchanges of one authorization code return exactly one access token
- [ ] After that race, no issued access token validates (the losing replay revoked the grant)
- [ ] Two concurrent refreshes with one refresh token return exactly one new token pair
- [ ] After that race, no access token validates
- [ ] After that race, the grant has no tokens left
- [ ] Two concurrent approvals of one consent request return exactly one code
- [ ] Two concurrent approvals of one consent request create exactly one grant
- [ ] Concurrent MCP booking creates for one member, on separate desks, stop at `MCP_DAILY_CREATE_LIMIT`
- [ ] Each race holds every racer after its transactional read of the contested document until all have read it, so no racer commits first
- [ ] Each new test fails when its handler reads the contested document outside its transaction
- [ ] The new tests run in CI through `npm run test:rules` (`.github/workflows/rules-tests.yml`)
- [ ] `npm test` still passes without the emulator (the new tests skip)
- [ ] NOT: changing `functions/` code, `firestore.rules`, `package.json` scripts or workflows

## Verify
- `npm run test:rules` → all pass, including the new tests
- `npm test` → all pass, new tests reported as skipped
- mutation: `sed -i '' -e 's/tx\.get(codeRef)/codeRef.get()/' -e 's/await tx\.get(ref)/await ref.get()/' functions/oauth/token.js && sed -i '' 's/(await tx\.get(ref))\.data(), now)/(await ref.get()).data(), now)/' functions/oauth/consent.js && sed -i '' 's/tx\.get(quotaRef)/quotaRef.get()/' functions/mcpBookings.js && npx --yes firebase-tools@15.25.1 emulators:exec --only firestore --project demo-danang "node --test test/firestore-mcp.rules.test.js"; git checkout functions` → the four new tests fail, the rest pass (macOS `sed -i ''`)
- `npm run lint && npm run build && (cd functions && npm run lint)` → clean
- regression: `test/mcp.test.js`, `test/mcpOauth.test.js` unchanged and green

## Notes
- `test/firestore-mcp.rules.test.js` already holds the emulator MCP contention tests and is skipped without `FIRESTORE_EMULATOR_HOST`, so extending it needs no script or CI change.
- A losing code exchange or refresh is a replay by design: it revokes the grant, so "at most one usable" can be zero.
- `racing()` in the test parks each racer after its first transactional read of the contested collection; without it one call could commit before the other's transaction starts and the sequential path would pass the same assertions. A read moved outside the transaction never parks, so the tests assert `racersMet`.
- The MCP cap test waits out the last minute before Hub midnight (UTC+7, no DST), since the handler reads the clock itself and a new Hub day resets the counter.
