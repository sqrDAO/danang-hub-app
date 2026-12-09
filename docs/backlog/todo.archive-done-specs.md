# Archive completed specs
**Phase**: — · **Deps**: —

Issue: #389

## Goal
Move every completed `docs/backlog/done.*.md` spec into `docs/backlog/archive/` so `docs/backlog/` lists only active work, and document the sweep in `CLAUDE.md`. The `todo.*` → `done.*` approval rename stays at the top level and stays the completion step; archiving is a later, separate bulk sweep.

## Files
- `docs/backlog/archive/done.*.md` (renamed) — every top-level `done.*` spec on `main` at the time of the sweep (239 as of this PR), moved with `git mv`
- `docs/knowledge/mcp-oauth-design.md`, `docs/knowledge/solana-dapp-store.md` (edited) — spec links point into `archive/`
- `docs/knowledge/README.md` (edited) — mention `archive/`
- `CLAUDE.md` (edited) — Backlog workflow: where finished specs end up, and how to run the sweep
- `docs/backlog/todo.archive-done-specs.md` (new) — this spec

## Acceptance
- [ ] After the sweep, `docs/backlog/` holds no `done.*.md` file at its top level; only `archive/` and `todo.*` specs remain
- [ ] Every moved file shows as a rename (`R`) against `main`, so `git log --follow` keeps its history
- [ ] No file outside `docs/reviews/` refers to `docs/backlog/done.<slug>.md`
- [ ] `CLAUDE.md` says when and how to sweep `done.*` into `archive/`
- [ ] NOT: changing the `todo.*` → `done.*` approval rename in `CLAUDE.md`
- [ ] NOT: moving `todo.*` specs
- [ ] NOT: editing past weekly reviews in `docs/reviews/` (dated snapshots)
- [ ] NOT: changing any spec's content beyond its own path links

## Verify
- `ls docs/backlog/done.*.md` → no such file
- `ls docs/backlog` → `archive` plus `todo.*` files only
- `git diff --name-status -M origin/main -- docs/backlog | grep -c '^R'` equals the number of `done.*` files `git ls-tree --name-only origin/main docs/backlog/ | grep -c '/done\.'` reports on `main`
- `git grep -n 'docs/backlog/done\.' -- ':!docs/reviews'` → no output
- No CI workflow or script globs `docs/backlog/done.*` (`git grep -n 'backlog' -- .github scripts package.json`)

## Notes
Bare-name links between specs (`done.foo.md` inside another spec) still resolve, because both files live in `archive/`. Archived specs hold no `../` relative links, so moving them one level down breaks nothing.

If `main` gains new top-level `done.*` specs before this merges, re-run `git mv docs/backlog/done.*.md docs/backlog/archive/` after merging `main` in; any left over after merge are picked up by the next sweep.
