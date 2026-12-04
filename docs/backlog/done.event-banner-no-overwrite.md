# Event banners cannot be overwritten
**Phase**: — · **Deps**: —

Advisory: GHSA-g3jf-h3ch-vxjm (private), item 4

## Goal
Any signed-in member could replace any file under `events/banners/`, including another event's banner, and upload non-image content there. Banners become create-only and limited to the image types the app uploads.

## Files
- `storage.rules` (edited) — `events/banners/{fileName}`: `create` only, JPEG/PNG/WebP, 5MB; no `update`

## Acceptance
- [ ] A signed-in member can create a new JPEG, PNG or WebP banner under 5MB
- [ ] Writing to an existing banner path is denied
- [ ] `application/octet-stream` and `image/svg+xml` uploads are denied
- [ ] NOT: admin-only delete and public read are unchanged
- [ ] NOT: amenity photo and avatar rules are unchanged

## Verify
- Firebase Rules test API (`projects/danang-hub-app:test`) with the new source → create PNG/WebP allowed; octet-stream, SVG, signed-out, 6MB, update and member delete denied
- `firebase deploy --only storage --project danang-hub-app` → released (manual owner deploy, CI does not deploy Storage rules)
- regression: create an event with a banner, and one from an imported link, in the app

## Notes
`uploadEventBanner` always names the object `<timestamp>-<name>` and sets an image content type, so no client change is needed.
