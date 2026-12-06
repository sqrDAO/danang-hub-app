# Decompose the member, admin and sign-in pages
**Phase**: — · **Deps**: —

## Goal

Make the seven route components in [#387](https://github.com/sqrDAO/danang-hub-app/issues/387) easier to navigate by grouping their existing views and state by workflow.

## Files

- `src/pages/member/Bookings.jsx` and `src/pages/member/bookings/` — booking forms, mutations, availability, plans and lists.
- `src/pages/member/Events.jsx` and `src/pages/member/events/` — registration, event form state, host profile and event lists.
- `src/pages/member/Profile.jsx` and `src/pages/member/profile/` — profile fields, display, preferences and validation.
- `src/pages/admin/Bookings.jsx` and `src/pages/admin/bookings/` — assignment, listing, filtering and row actions.
- `src/pages/admin/Events.jsx` and `src/pages/admin/events/` — event management, event cards and host details.
- `src/pages/admin/Amenities.jsx` and `src/pages/admin/amenities/` — amenity cards, photo handling and edit form.
- `src/pages/auth/Login.jsx` and `src/pages/auth/login/` — email, password recovery and wallet sign-in.
- `src/components/event/HostProfileModal.jsx` — shared host profile for both event routes.

## Acceptance

- [ ] All seven existing route imports still resolve to their original default component.
- [ ] Each route file is at most 350 lines.
- [ ] Each extracted module groups code by its callers' workflow.
- [ ] Existing JSX, state ownership, query keys, mutations and CSS loading preserve current behavior.
- [ ] The repository's clean-code limits pass.

## Verify

- `npm run lint` passes.
- `npm test` passes.
- `npm run build` creates the production bundles.
- Load the login, member and admin pages through the local dev server and check their module dependencies.
