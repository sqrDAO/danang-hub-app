# Point stale functions/index.js references at the modules that hold the code
**Phase**: — · **Deps**: —

## Goal
#391 split the Cloud Functions handlers out of `functions/index.js` into domain modules, but five comments still name the old file. Point each at the module that now holds the code. Refs #397.

## Files
- `src/utils/conflictCheck.js` (edited) — `slot-unavailable` is raised in `functions/callables.js`
- `src/utils/emailVerification.js` (edited) — `getVerifiedEmail` lives in `functions/triggers.js`
- `src/services/partners.js` (edited) — `removePartner` lives in `functions/callables.js` (moved there by #403)
- `src/services/functions.js` (edited) — `deleteMemberAccount` lives in `functions/callables.js`
- `.github/copilot-instructions.md` (edited) — "Cloud Functions" heading and the "single file" sentence
- `docs/backlog/todo.stale-index-comments.md` (new) — this spec

## Acceptance
- [ ] Each of the four source comments names the module where its symbol is exported
- [ ] The copilot-instructions section says handlers live in domain modules and `index.js` sets the region and re-exports
- [ ] NOT: any change to code, strings, or locale files
- [ ] NOT: edits to `docs/knowledge/*`, `docs/reviews/*`, `docs/backlog/done.*` or `CLAUDE.md` (historical or separate scope)

## Verify
- `git diff origin/main --stat` → only the files above change
- `git diff origin/main -U0 -- src | grep '^[+-]' | grep -v '^[+-]\s*//' ` → only `+++`/`---` header lines
- `npm run lint && npm run build` → green
