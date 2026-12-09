# react-router-dom 7 and i18next 26
**Phase**: — · **Deps**: dependency-overrides · **Issue**: #400 (PR 3 of 3)

## Goal
Clear the last app `npm audit` findings (react-router, react-router-dom, i18next) by moving
to `react-router-dom` 7.18.7 and `i18next` 26.7.2. Members see no difference.

## Files
- `package.json` (edited) — `react-router-dom` ^7.18.7, `i18next` ^26.7.2
- `package-lock.json` (edited) — regenerated
- `src/main.jsx` (edited) — `<BrowserRouter useTransitions={false}>` keeps v6 navigation

## Acceptance
- [ ] `npm audit` in the app reports 0, was 3.
- [ ] `react-i18next` stays 15.7.4 and `npm ls i18next` shows no `invalid`.
- [ ] Plural keys `memberBookings.modal.durationHours`/`durationMinutes` render "1 hour"/"3 hours" in EN and "1 giờ"/"3 giờ" in VI.
- [ ] Navigating to a lazy page not yet loaded shows `RouteFallback`, as in v6.
- [ ] NOT: a change to routes in `src/App.jsx` or to the `ProtectedRoute` pattern.
- [ ] NOT: `i18next` 27 (needs `react-i18next` 18; separate follow-up).

## Verify
- `npm audit` → 0 vulnerabilities
- `npm run lint && npm run build && npm test` → green
- manual, `npm run dev`: sign in, open each nav page, open a booking modal in EN and VI, hit `/login?redirect=/member/bookings` signed out → lands on bookings after sign-in, unknown path → `/`
- regression: `npm run test:rules`, `cd functions && npm run lint`

## Notes
- v7 wraps navigations in `React.startTransition` by default, so a tap on a not-yet-loaded
  lazy page would keep the old page on screen instead of the `Suspense` fallback in
  `src/App.jsx`. `useTransitions={false}` turns that off.
- The app uses declarative routing only (no data router, `json`, `defer` or nested splat
  routes), so the other v7 migration items do not apply.
- `vite.config.js`'s `react-vendor` chunk still holds the router: v7's `react-router-dom`
  re-exports `react-router`, which Rollup pulls into the same chunk (162 → 181 kB).
- i18next 24–26 removed v3 JSON plurals, `initImmediate` and `interpolation.format`; the
  app uses none of them. VI has no `one` category and falls back to the bare key.
