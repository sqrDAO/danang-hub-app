# ChatGPT app directory: readiness checklist
**Phase**: — · **Deps**: privacy-terms-pages · **Issue**: [#323](https://github.com/sqrDAO/danang-hub-app/issues/323)

## Goal
Listing the Hub in ChatGPT's app directory is mostly account, review and listing work outside the code. A doc that checks OpenAI's rules against the existing MCP server and drafts every submission field lets the owner submit without an engineer.

## Files
- `docs/knowledge/chatgpt-app-listing.md` (new) — requirements checklist, server gap check, annotation reasons, reviewer test cases, draft EN/VI listing text, owner steps
- `docs/knowledge/mcp-booking.md` (edited) — ChatGPT section links the listing doc; custom connector stays the way in until the app is listed
- `README.md` (edited) — AI Agent Booking feature line links the listing doc
- `firebase.json` (edited) — rewrite `/.well-known/openai-apps-challenge` → `/openai-apps-challenge.txt`, ahead of the `**` catch-all

## Acceptance
- [ ] The doc lists OpenAI's submission requirements with links to OpenAI's pages
- [ ] The doc marks each requirement as met, missing, or owner action
- [ ] The doc gives a one-line reason for each annotation on each of the seven tools
- [ ] The annotation reasons match the values `createServer` in `functions/mcpServer.js` sends
- [ ] The doc has exactly five positive and three negative reviewer test cases
- [ ] Each negative test case quotes the server's real error message
- [ ] Draft listing text is in English and Vietnamese
- [ ] Every draft listing field is within OpenAI's length limit
- [ ] The privacy and terms URLs given are the live `/privacy` and `/terms` redirects
- [ ] `mcp-booking.md` and the README link the doc
- [ ] NOT: ChatGPT UI widgets (plain tools only for the first listing)
- [ ] NOT: changes to tools, annotations, booking rules or MCP rate limits
- [ ] `/.well-known/openai-apps-challenge` returns 404 while `public/openai-apps-challenge.txt` is absent
- [ ] `/.well-known/openai-apps-challenge` returns the file as `text/plain` once it exists
- [ ] NOT: the token file itself (one-file follow-up once the owner has the token)

## Verify
- `npm run lint && npm run build && npm test` → green (docs plus one `firebase.json` rewrite; regression check)
- `grep -n "Hint" functions/mcpServer.js` → values match the doc's annotation table
- `curl -sI https://app.danangblockchainhub.com/privacy` → 301 to sqrdao.com
- `npm run build && firebase emulators:start --only hosting`, then `curl -si localhost:5000/.well-known/openai-apps-challenge` → 404; with a test `dist/openai-apps-challenge.txt` → 200 `text/plain` with its contents; `/dashboard` → 200 HTML

## Notes
- Requirements were read from developers.openai.com on 2026-12-08. OpenAI now says "plugins" for "apps". Recheck the portal before submitting.
- The two OpenAI pages disagree on whether annotation reasons are still required. The doc includes them anyway.
- Plain tools only for the first listing, per the user's decision on 2026-12-08.
