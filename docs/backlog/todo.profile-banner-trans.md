# Profile banner without raw HTML
**Phase**: — · **Deps**: —

## Goal
`ProfileCompleteBanner` is the last `dangerouslySetInnerHTML` in `src/` (#322). Render it with
react-i18next `<Trans>` instead, so the bold missing-fields text no longer goes through raw HTML.

## Files
- `src/pages/member/Profile.jsx` (edited) — `ProfileCompleteBanner` renders `<Trans>` with `components={{ strong: <strong /> }}` and `values={{ fields }}`

## Acceptance
- [ ] `git grep dangerouslySetInnerHTML -- src` returns nothing.
- [ ] The banner bolds the missing fields in EN.
- [ ] The banner bolds the missing fields in VI.
- [ ] Several missing fields still read as one `Intl.ListFormat` list.
- [ ] NOT: the `profile.completeBanner` strings in `src/locales/en.json` or `src/locales/vi.json` change.
- [ ] NOT: `escapeValue` in `src/i18n/index.js` changes.

## Verify
- `git grep dangerouslySetInnerHTML -- src` → no output
- `npm run lint && npm run build` → green
- `npm test` → all pass
- `npm run dev`, profile missing one field → banner names it in bold, EN and VI
- `npm run dev`, profile missing several fields → "A, B and C" in bold, EN and VI
- regression: banner hides once the profile is complete

## Notes
Same pattern as `src/components/event/AttendeeCount.jsx`. `<Trans>` builds React nodes, so text
in `fields` renders as text; tags other than the mapped `<strong>` never become live HTML.
