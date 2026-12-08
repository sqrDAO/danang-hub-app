# Archive completed specs
**Phase**: — · **Deps**: —

Issue: #389

## Goal
Move every completed `docs/backlog/done.*.md` spec into `docs/backlog/archive/` so `docs/backlog/` lists only active work. The `todo.*` → `done.*` rename stays the completion step; archiving is a later, separate sweep.

## Files
- `docs/backlog/archive/done.*.md` (renamed) — the 230 completed specs, moved with `git mv`
- `docs/knowledge/mcp-oauth-design.md` (edited) — spec link points into `archive/`
- `docs/knowledge/README.md` (edited) — mention `archive/`
- `CLAUDE.md` (edited) — one sentence on where finished specs end up
- `docs/backlog/todo.archive-done-specs.md` (new) — this spec

## Acceptance
- [ ] `docs/backlog/` holds no `done.*.md` file at its top level
- [ ] `docs/backlog/archive/` holds 230 `done.*.md` files
- [ ] Each moved file shows as a rename (`R`) in `git status`, so `git log --follow` keeps its history
- [ ] No file outside `docs/reviews/` refers to `docs/backlog/done.<slug>.md`
- [ ] NOT: changing the `todo.*` → `done.*` approval rename in `CLAUDE.md`
- [ ] NOT: editing past weekly reviews in `docs/reviews/` (dated snapshots)
- [ ] NOT: changing any spec's content beyond its own path links

## Verify
- `ls docs/backlog/done.*.md` → no such file
- `ls docs/backlog/archive | wc -l` → `230`
- `git grep -n 'docs/backlog/done\.' -- ':!docs/reviews'` → no output
- `npm run lint && npm run build && npm test` → green (no code changed)

## Notes
Bare-name links between specs (`done.foo.md` inside another spec) still resolve, because both files moved into the same folder.
