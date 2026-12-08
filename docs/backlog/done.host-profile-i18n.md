# Translate the host profile dialog
**Phase**: — · **Deps**: — · **Issue**: [#399](https://github.com/sqrDAO/danang-hub-app/issues/399)

## Goal
`HostProfileModal` hardcodes English section labels and the admin Events page passes a hardcoded `fallbackTitle="Host"`, so Vietnamese users see English. Route them through i18n like the member page does.

## Files
- `src/components/event/HostProfileModal.jsx` (edited) — labels use existing `profile.*` keys via `useTranslation`
- `src/pages/admin/Events.jsx` (edited) — `fallbackTitle={t('memberEvents.host')}`
- `src/locales/en.json` (edited) — add `profile.contact`
- `src/locales/vi.json` (edited) — add `profile.contact`

## Acceptance
- [ ] Professional, Company, Role, LinkedIn, Website, Contact, Email, Phone and About render from i18n keys in the modal
- [ ] Admin modal title falls back to `memberEvents.host` when the member has no display name
- [ ] `profile.contact` exists in both locales
- [ ] NOT: new keys for labels that already exist under `profile.*`
- [ ] NOT: any change to what data the modal shows

## Verify
- `npm run lint && npm run build` → green
- `npm test` → passes
- regression: member Events host dialog still renders; switch to VI and open a host dialog from admin and member Events
