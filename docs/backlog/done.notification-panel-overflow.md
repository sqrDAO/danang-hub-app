# Notification panel: keep it on screen between 481 and ~540px
**Phase**: — · **Deps**: — · **Issue**: #313

## Goal
Above 480px the panel's right edge sits under the bell, so when the bell is
closer to the left than the panel is wide, the panel spills off the left edge
(left ≈ −45px at 481px). Clamp its position so it always keeps a 12px margin.

## Files
- `docs/backlog/todo.notification-panel-overflow.md` (new) — this spec.
- `src/components/NotificationBell.css` (edited) — `.notification-panel` right
  edge is `max(bell right edge, panel width + 0.75rem)` instead of the bell's
  right edge alone; panel width moves to a local custom property used by both.

## Acceptance
- [ ] At 481, 500 and 520px the open panel's left edge is ≥ 12px.
- [ ] At 481, 500 and 520px the open panel's right edge is ≤ viewport width − 12px.
- [ ] When it fits, the panel's right edge still lines up with the bell's right edge.
- [ ] At 390px the pinned phone layout is unchanged.
- [ ] At 1280px the panel position is unchanged.
- [ ] NOT: no change to `useAnchoredPopover` or the user menu.
- [ ] NOT: the ≤480px breakpoint is not moved.

## Verify
- `npm run lint` → zero warnings.
- `npm run build` → succeeds.
- `npm run dev:skipauth` → open the bell at 390, 481, 500, 520 and 1280px wide:
  the panel is fully on screen with a ≥12px margin at every width; 390 and
  1280 match `main`.
- regression: user menu (avatar) still opens right-aligned under the avatar.

## Notes
- Decision: slide the panel right just enough to fit, rather than widening the
  phone breakpoint. The bell's distance from the right edge depends on which
  header icons sit beside it, so a fixed breakpoint can break again.
- `left` holds the panel's right edge (`translate: -100%`), which is why the
  clamp is a `max()` on `left`.
