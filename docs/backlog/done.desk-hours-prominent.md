# Prominent monthly desk hours on My Bookings (#438)
**Phase**: — · **Deps**: —

## Goal
The monthly desk allowance on My Bookings is one small grey line that shows hours used, so members miss it and
have to subtract to know what's left. Show it as a small stat block that leads with the hours left, with a bar and
the reset date.

## Files
- `src/pages/member/bookings/AmenitiesSection.jsx` (edited) — `DeskHoursUsed` becomes a stat block: label, hours left, `<progress>`, caption
- `src/pages/member/Bookings.css` (edited) — `.desk-hours` styles; amber bar via `accent-color`
- `src/utils/monthlyHours.js` (edited) — `hubMonthResetsAt(now)`: start of the next hub month
- `test/monthlyHours.test.js` (edited) — reset date at month and year ends, hub time
- `src/locales/en.json`, `src/locales/vi.json` (edited) — `monthlyHours.label`, `left`, `usage`, `bar`; `used` removed

## Acceptance
- [ ] A member sees "Desk hours this month", then "40h left" in the large display font, for 0 hours used
- [ ] The bar is a `<progress max="40">` whose value is the hours used, with an accessible name
- [ ] The caption reads "0 of 40 used · resets <1st of next month>" with the date in the UI language
- [ ] Partial hours show one decimal (12.5); hours left never go below 0
- [ ] At 0 hours left the value turns the error color
- [ ] Admins (exempt) see no block, as before
- [ ] VI copy matches EN keys and placeholders (`test/locales.test.js`)
- [ ] NOT: no change to how hours are counted or enforced (`monthOverLimit`, `functions/monthlyHours.js`)

## Verify
- `npm run lint && npm run build && npm test && npm run knip` → green
- `npm run dev:skipauth`, open `/member/bookings` in dark and light, EN and VI → block shows, bar and caption correct
- regression: booking a desk over the limit still shows the `monthlyHours.blocked` toast
