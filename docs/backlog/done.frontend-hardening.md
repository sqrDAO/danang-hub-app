# Frontend hardening: profile links, push links, register confirm, sign-out cache
**Phase**: — · **Deps**: — · Issue: #360

## Goal
Close four defence-in-depth gaps from the 2026-12-04 security review. Profile links render only as web links, and the rules refuse new non-web values. Push links can't leave the origin. A register link from outside the app asks first. Sign-out clears cached Storage images.

## Files
- `src/components/ProfileLink.jsx` (new) — renders a profile URL as a link only when `isWebLink` passes, else plain text
- `src/pages/admin/Members.jsx` (edited) — use `ProfileLink`
- `src/components/event/HostProfileModal.jsx` (edited) — use `ProfileLink`
- `src/pages/member/profile/ProfileDetails.jsx` (edited) — use `ProfileLink`
- `firestore.rules` (edited) — owner create/update: `linkedIn`/`website` unchanged, empty, or `http(s)://…`
- `test/firestore-member-profile-fields.rules.test.js` (edited) — rules cases for the above
- `public/sw.js` (edited) — `toSameOriginPath` always parses and keeps path only
- `src/utils/eventRegistrationAction.js` (edited) — optional `confirm(event)` step before registering
- `test/eventRegistrationAction.test.js` (edited) — declined / confirmed cases
- `src/pages/member/events/useMemberEventQueryActions.js` (edited) — confirm unless navigation state marks an in-app click
- `src/pages/Home.jsx` (edited) — navigate to `?action=register` with in-app state
- `src/contexts/AuthContext.jsx` (edited) — logout deletes `firebase-storage-cache`
- `src/locales/en.json`, `src/locales/vi.json` (edited) — confirm prompt

## Acceptance
- [ ] A stored `linkedIn`/`website` not starting with `http(s)://` renders as plain text, not an `<a>`
- [ ] Owner create/update with a new non-empty `linkedIn` or `website` not matching `http(s)://.+` is refused by rules
- [ ] Owner update leaving a legacy non-web value unchanged still succeeds
- [ ] NOT: admin updates gain the link check
- [ ] `toSameOriginPath('//evil.example/x')` returns `/x`
- [ ] Opening `/member/events?action=register&eventId=…` from outside the app shows a confirm with the event title; Cancel registers nothing
- [ ] Register from the Home page registers without a second prompt
- [ ] Logout deletes the `firebase-storage-cache` cache (best effort, never blocks sign-out)
- [ ] NOT: `joinWaitlist`/`leaveWaitlist` deep links change

## Verify
- `npm run lint && npm run build && npm test` → green
- `npm run test:rules` → green
- manual: dev server, paste a register link in a new tab → confirm shown; Home → Register → no prompt
- manual: DevTools → Application → Cache Storage → log out → `firebase-storage-cache` gone

## Notes
React Router navigation `state` is set only by in-app `navigate()`, so an outside link can't skip the confirm.
