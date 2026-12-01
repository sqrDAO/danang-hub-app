# Public Privacy Policy and Terms pages
**Phase**: — · **Deps**: — · **Issues**: [#323](https://github.com/sqrDAO/danang-hub-app/issues/323), [#324](https://github.com/sqrDAO/danang-hub-app/issues/324)

## Goal
The ChatGPT app directory (#323) and the Solana dApp Store (#324) both require public privacy policy and terms URLs, and `/privacy` and `/terms` 404 today. Add both as public, signed-out pages in the app, with content drawn from what the code actually collects and does.

## Files
- `src/pages/legal/LegalPage.jsx` (new) — one page that renders the `privacy` or `terms` document from the locale files, with its effective date
- `src/pages/legal/LegalPage.css` (new) — page-scoped reading layout
- `src/App.jsx` (edited) — lazy `/privacy` and `/terms` routes outside `ProtectedRoute`
- `src/components/Footer.jsx` (edited) — "Legal" link group
- `src/components/Header.jsx` (edited) — public Amenities/Events anchors lead to Home's sections from other public pages
- `src/pages/auth/Login.jsx`, `src/pages/auth/Login.css` (edited) — Privacy and Terms links under the sign-in card
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `legal.*` content, footer and login link labels
- `README.md` (edited) — feature list mentions the two pages

## Acceptance
- [ ] `/privacy` renders the privacy policy while signed out.
- [ ] `/terms` renders the terms while signed out.
- [ ] Both pages render while signed in, inside the normal layout.
- [ ] Both pages show an effective date formatted in the app language.
- [ ] Both pages render in Vietnamese when the app language is Vietnamese.
- [ ] Both routes are lazy-loaded chunks.
- [ ] The footer links to both pages.
- [ ] The login page links to both pages.
- [ ] On `/privacy` and `/terms`, the header's Amenities and Events links go to those sections on `/`.
- [ ] Every data practice the privacy policy states is traceable to code, rules or config in this repo.
- [ ] NOT: a consent checkbox or "by signing up you agree" gate on sign-up.
- [ ] NOT: any change to data collection, rules or functions.

## Verify
- `npm run lint && npm run build && (cd functions && npm run lint) && npm test` → green
- `npm run build` output lists a separate `LegalPage-*.js` chunk
- `npm run build && npm run preview`, signed-out browser: open `/privacy` and `/terms` → each page renders; switch to VI in the header → Vietnamese text
- footer on `/` → Privacy Policy and Terms links open the pages; `/login` → same links under the card
- regression: `/`, `/login`, `/oauth/consent` and a protected route (`/member`) behave as before

## Notes
- Wording is a draft for sqrDAO to approve before merge; it is not legal advice. Facts that only sqrDAO can supply (legal entity, postal address, governing law, minimum age, retention periods not set in code, Storage bucket location) are left out of the text rather than guessed, and listed in the PR for the approver.
- Content lives in the locale files as `legal.<doc>.sections` arrays (`heading`, `paragraphs`, `items`) read with `returnObjects`, so the approver edits text, not JSX.
- The effective date is one constant in `LegalPage.jsx`; set it to the approval date when the wording is final.
- Firestore location (asia-southeast1) was confirmed with `firebase firestore:databases:get`; functions are pinned to us-central1.
