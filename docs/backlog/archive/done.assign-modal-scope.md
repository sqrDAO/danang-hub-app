# Admin Bookings: render the Assign modal inside the page wrapper
**Phase**: — · **Deps**: — · **Issue**: [#336](https://github.com/sqrDAO/danang-hub-app/issues/336)

## Goal
#244 scoped admin Bookings styles to `.admin-bookings-page`, but `<AssignBookingModal>` renders as a sibling of that wrapper, so its conflict error loses the red error box. Render it inside the wrapper.

## Files
- `src/pages/admin/Bookings.jsx` (edited) — move `<AssignBookingModal>` inside `<div className="container admin-bookings-page">`

## Acceptance
- [ ] `<AssignBookingModal>` is a descendant of `.admin-bookings-page`.
- [ ] A conflicting slot in the Assign modal shows the error in the red error box (`--color-error-bg` background, `--color-error-border` border).
- [ ] NOT: CSS changes, or changes to the modal's behavior.

## Verify
- `npm run lint && npm run build` → green
- `VITE_SKIP_AUTH=true npm run dev`, admin Bookings → Assign booking → pick a slot that conflicts → error shows in the red box
- regression: the modal still opens, closes and assigns a booking
