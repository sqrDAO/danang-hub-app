# Popover fallback for iOS Safari 16.x
**Phase**: — · **Deps**: —

## Goal
#309 moved the header user menu, notification panel and Login wallet pickers onto `popover="auto"`, and on browsers without the Popover API (iOS Safari 16.4–16.x, inside the supported floor) `matches(':popover-open')` throws, so every wallet sign-in fails and the menus never open. Guard every Popover API call and give those browsers a small click/Esc/light-dismiss fallback so sign-in works and the three panels open and close.

## Files
- `src/utils/popover.js` (new) — `isPopoverOpen`, `showPopover`, `hidePopover` (native when present, a `data-popover-open` attribute plus synthetic `beforetoggle`/`toggle` events otherwise) and `installPopoverFallback` (document capture listeners: `popovertarget` click, light dismiss, Esc)
- `src/utils/walletSignIn.js` (new) — the Login `signIn` steps (close pickers via Login's `closeWalletPickers`, then connect), pure so it is unit-testable
- `src/main.jsx` (edited) — installs the fallback before render; a no-op where the API exists
- `src/hooks/useAnchoredPopover.js` (edited) — `hidePopover` moves to `utils/popover`; toggle listeners move to `document` (capture) so a popover that mounts after the hook is still tracked; without the API, each placement is offset by the popover's containing block; `trackAnchor` exported for tests
- `src/components/Header.jsx`, `src/components/NotificationBell.jsx` (edited) — import `hidePopover` from `utils/popover`
- `src/pages/auth/Login.jsx` (edited) — pickers open through `showPopover`; `signIn` uses `walletSignIn`
- `src/components/MemberCombobox.jsx`, `src/components/Toast.jsx` (edited) — close through the guarded `hidePopover`
- `src/styles/globals.css` (edited) — fallback display rules for `[popover]` without `:popover-open` support
- `src/pages/auth/Login.css`, `src/components/Toast.css` (edited) — open-state display rules that don't depend on `:popover-open` parsing; without the API, `.login-container` drops `overflow: hidden` (its decorations go `position: fixed`) so it can't clip the picker
- `test/popover.test.js` (new) — no-API and native-API behavior of the helpers, the fallback controller and wallet sign-in
- `test/anchoredPopover.test.js` (new) — `trackAnchor` placement after scroll and resize, with and without the API

## Acceptance
- [ ] `hidePopover` does not throw when `showPopover` is undefined and `matches(':popover-open')` throws
- [ ] Wallet sign-in reaches `connect()` when the Popover API is absent
- [ ] Without the API, a `popovertarget` click opens the header menu
- [ ] Without the API, a `popovertarget` click opens the notification panel
- [ ] Without the API, a second `popovertarget` click closes its popover
- [ ] Without the API, a press outside (pointerdown + pointerup) closes an open fallback popover
- [ ] Without the API, Esc closes an open fallback popover
- [ ] Without the API, opening one auto popover closes the other
- [ ] Without the API, a pan that starts outside (pointercancel) leaves the popover open
- [ ] Without the API, a click whose default was prevented (Login wallet buttons) does not toggle the picker
- [ ] Without the API, an ancestor's `stopPropagation()` on the click does not stop the `popovertarget` toggle
- [ ] The Login wallet picker sits under the wallet row, with and without the API
- [ ] Without the API, the wallet picker stays under the wallet row after a scroll or resize
- [ ] Without the API, `.login-container` does not clip the wallet picker
- [ ] The wallet button's `aria-expanded` follows its picker, with and without the API
- [ ] With the API, the helpers call the native methods and `installPopoverFallback` adds no listeners
- [ ] No `matches(':popover-open')` call in `src/` outside `utils/popover.js`
- [ ] NOT: new npm dependencies (no polyfill package)
- [ ] NOT: raising the supported floor above iOS Safari 16.4

## Verify
- `npm test` → all pass, including `test/popover.test.js`
- `npm run lint` → exit 0, 0 warnings
- `npm run build` → exit 0
- `git grep -n "popover-open'" src` → only `src/utils/popover.js`
- `npm run dev:skipauth` in Chrome → header menu, notification bell and `/login` wallet pickers open, close on outside click and Esc, as on `origin/main`
- headless Chrome with the API removed before load (`showPopover` deleted, `:popover-open` selectors throwing) → same checks pass, no uncaught errors; `origin/main` under the same simulation throws on wallet sign-in
- regression: Toast and admin MemberCombobox still show on Chrome

## Notes
Issue: https://github.com/sqrDAO/danang-hub-app/issues/326

- Popover API: Chrome 114, Firefox 125, Safari 17. Floor is iOS Safari 16.4 (web push), set in `done.modernizations-290.md`.
- modern-web-guidance recommends `@oddbird/popover-polyfill`; this change keeps the fix dependency-free (the issue's option a) because only three `popover="auto"` panels need it and the hook already consumes `beforetoggle`/`toggle` events.
- A fallback popover is not in the top layer, so `position: fixed` resolves against the nearest `backdrop-filter`/`transform` ancestor (the login card, the header). `useAnchoredPopover` measures that origin with a probe on every placement (it moves on scroll) and subtracts it.
- Pre-existing (#309): the hook attached its toggle listeners to `popoverRef.current` in a mount effect, but Login's pickers can mount after it, so `isOpen` never updated and the picker could open unplaced. Document-level capture listeners fix both modes.
- The fallback's click listener is in capture (immune to `stopPropagation()`) and toggles in the next task, after React's root handler, so `event.preventDefault()` in a React `onClick` (Login wallet buttons) cancels it, matching native `popovertarget`. Not a microtask: on a real click those run between listeners.
