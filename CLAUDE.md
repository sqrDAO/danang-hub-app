# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Member portal for the Da Nang Blockchain Hub coworking space. React 18 + Vite (plain JS, no TS) + Firebase (Auth, Firestore, Storage, Cloud Functions Node.js 22), PWA, EN/VI i18n. Members book amenities and run events; admins approve and manage.

`README.md` = source of truth for the **feature list**, **Cloud Functions table**, **project structure**, **Firestore collections**, and **setup/env vars**. Read it before changing those; don't duplicate its tables.

## Commands

- `npm run dev` — Vite dev server at :3000
- `npm run build` — production build
- `npm run lint` — eslint (see Clean-code caps below for the warning ratchet)
- `npm run preview` — preview production build
- `npm version minor|patch --no-git-tag-version` — bump the app version in a release PR; the deploy tags `v<version>` (README → Versions & Releases)
- `firebase deploy --only functions|firestore:rules|storage` — partial deploys
- `npm run emulators` — build and serve the app with local Firebase emulators
- `firebase functions:log` — live function logs
- `npm test` — `node --test` over `test/*.test.js` (thin: pure helpers only, no component or Firestore coverage)
- `npm run test:rules` — Firestore and Storage rules tests (`test/*.rules.test.js`) against the emulators; needs Java. Runs in CI (`.github/workflows/rules-tests.yml`)
- `npm run test:emulators` — Cloud Functions integration tests (`test/*.emulator.test.js`): the real functions in the Functions emulator with Auth, Firestore and Storage. Covers desk auto-approval, `checkBookingConflicts` and `deleteMemberAccount`; runs in the same CI job. Params for the fake project are in `functions/.env.demo-danang`
- Other behavior (UI, other functions) is still verified by hand: dev server or emulators; for functions, `cd functions && npm run serve`.

## Architecture (non-obvious)

> Deep reference: `docs/knowledge/data-flow.md` traces auth → booking lifecycle → event lifecycle → Cloud Functions wiring → security rules. The bullets below are the load-bearing invariants; read the doc for the trace.

- **Service layer only.** Firebase calls live in `src/services/*`; lint (`no-restricted-imports`) rejects `firebase/*` imports elsewhere in `src/`, except `firebase/auth` in `AuthContext.jsx`. Pages own server state via React Query (keys `['collection', optionalId]`, `refetchOnWindowFocus: false`, `retry: 1`).
- **Region pin.** Functions run in `us-central1` (`REGION` in `functions/index.js`); `test/regionPin.test.js` fails unless the client, the MCP URL, the hosting rewrites and the CSP all match it. An asia-southeast1 attempt was rolled back over an IAM gap.
- **Conflict checking is advisory.** `checkBookingConflicts` is a callable; `firestore.rules` does NOT enforce overlap/hours/capacity, so the callable is the only check. Its client wrapper (`src/services/functions.js`) retries transient errors once, then throws, and every caller fails closed; `invalid-argument` with `details.reason: 'slot-unavailable'` means the amenity refuses that slot (closure/hours/days), a bare `invalid-argument` is a bad request (`src/utils/conflictCheck.js`). Don't assume the DB protects you.
- **Booking status is rules-enforced for members.** `pending → approved → checked-in → completed | cancelled`. Owners can only set `cancelled` (and delete only while `pending`); all other transitions are admin or scheduler (`autoCheckoutExpiredBookings`, hourly).
- **Desks are the only shared amenity.** `AMENITY_TYPES_WITH_CAPACITY_CONCURRENCY = ["desk"]` — a request is refused only when the peak number of bookings seated at one instant of it reaches `capacity` (`functions/availabilityDecision.js`, pure and property-tested); every other type is single-occupancy.
- **Everything is Asia/Ho_Chi_Minh.** Client: `src/utils/timezone.js` (`parseHubDateTime` treats `datetime-local` strings as +07:00). Functions: `Intl`-based hub-day math. Office amenities default 9–18 Mon–Fri; event space 18–22 weekdays / 9–22 weekends (`EVENT_SPACE_AVAILABILITY` in `src/services/amenities.js`). Amenity availability fields are **top-level** (`startHour`, `endHour`, `availableDays`), not nested.
- **Wallet auth = custom tokens.** `generateWalletNonce` builds the sign-in message (EIP-4361 text for EVM, same layout for Solana: allowlisted domain + URI, address, chain, nonce, 5-min expiry) and stores it in `nonces/{random nonceId}` → wallet signs that exact text → `verifyWalletSignature` (ethers/nacl verify over the stored message, then atomic nonce consume) → uid `eth_<addr>`/`sol_<addr>`. The client never builds the message. Server half in `functions/walletMessage.js`, client in `src/services/walletAuth.js`.
- **Notifications are function-written only.** Clients can read their own and update only the `read` field (`firestore.rules`); `notifyEventStatusChange` writes them and sends the nodemailer email (`EMAIL_*` env, `EMAIL_PASS` secret).
- **Member profile auto-creates** in `members/{uid}` on first login (`AuthContext.createUserProfile`, `membershipType: 'member'`). Admin = `membershipType === 'admin'`; owners cannot change their own `membershipType` (rules).
- **Fixed desk plans** = one independent booking doc per working day sharing a `planGroupId`. Members cancel approved days only as a whole plan, via `cancelFixedDeskPlan`; the app offers no single-day cancel for approved days (pending days keep the usual Cancel and Delete). It runs client-side and cancels each day under the owner rule, so `firestore.rules` must keep letting owners cancel approved `fixed-desk` days (don't tighten it to `partner-desk` only).

## Conventions

- All theme colors via CSS custom properties in `src/styles/globals.css`; dark variants under `[data-theme="dark"]`. Glassmorphism (backdrop-filter, translucent backgrounds), `'Outfit'` font, 12px border-radius.
- User-visible strings go through react-i18next keys (`src/locales/en.json` + `vi.json`) — both locales updated in the same change; `test/locales.test.js` checks key and placeholder parity and that literal `t('a.b')` keys exist.
- Routes are lazy-loaded in `App.jsx` except `/`; new routes follow the `ProtectedRoute` + `requireAdmin`/`requireProfileComplete` pattern.
- Firestore writes set `createdAt`/`updatedAt` ISO strings; date fields use `Timestamp.fromDate` at the service boundary and `.toDate()` on read.

## Checks (green before marking work done)

- `npm run lint` — eslint (warning ratchet, see below)
- `npm run build` — vite production build (catches import/JSX errors; closest thing to CI)
- `cd functions && npm run lint` — functions are linted separately (Google style, build-blocking on deploy)
- `npm test` — node's built-in runner over `test/*.test.js`
- `npm run knip` — dead-code ratchet against `knip-baseline.txt`; a new unused export/file/dependency fails, and so does a baseline entry that's gone (`npm run knip -- --update` after cleanups)
- `cd functions && npm run typecheck` — `tsc` over `functions/` files with `// @ts-check`; add the comment to new Functions modules
- `npm run test:rules` — when `firestore.rules`, `storage.rules` or a rules test changes
- `npm run test:emulators` — when a booking trigger, `checkBookingConflicts`, account deletion or an emulator test changes
- No test opens the UI, so the suite proves little about it on its own — still verify behavior in `npm run dev` or `firebase emulators:start`.

### Clean-code caps (`eslint.config.js`, scoped to `src/**`)

`complexity` ≤ 10, `max-statements` ≤ 30, `max-params` ≤ 5, `max-depth` ≤ 4, `max-nested-callbacks` ≤ 4 — all **`error`**, and the `lint` script runs `--max-warnings 0`, so any violation or new warning fails the build. Keep functions under the caps by extracting helpers/subcomponents; lint rejects `eslint-disable` for these rules.

`eslint-suppressions.json` records the `complexity` violations that eslint 9's stricter counting (`?.`, `??` and default values count as branches) surfaced in existing code. Never add to it. When you fix one, run `npx eslint . --prune-suppressions` (lint fails until you do), so the count only goes down.

## Backlog workflow (STRICT)

Issue first, spec when work begins. Findings, audits and proposed work start as a labeled GitHub issue, not a `todo.*` spec. Whoever picks up the issue writes `docs/backlog/todo.<slug>.md` (linking the issue) before writing code. No implementation without a spec. Rename to `done.<slug>.md` **only after explicit human approval** — that rename is the completion source of truth. The rename stays at the top level; `done.*` specs are later swept in bulk into `docs/backlog/archive/` so the top level lists only active work.

Archive sweep: when top-level `done.*` specs pile up (roughly monthly), open a `chore/` PR that runs `git mv docs/backlog/done.*.md docs/backlog/archive/` and repoints any full-path links (`git grep -n 'docs/backlog/done\.' -- ':!docs/reviews'` must print nothing). Leave `todo.*` specs and dated `docs/reviews/` snapshots alone.

Loop: **Issue** (exists or opened first) → **Plan** (write spec) → **Do** (implement; update spec first if scope changes) → **Check** (`npm run lint && npm run build` green) → **Verify** (walk the spec's `## Verify`) → **Act** (present outputs; await approval; rename `todo.*` → `done.*`).

Phase gate: for specs tagged `Phase: 1–4`, the rename IS the phase gate — don't start the next phase's spec until the prior phase's is renamed `done.*` after approval.

## Git workflow

Branch off `main` per spec. Never commit to `main`; human merges PRs. Spec rename ships in the same PR as the implementation. Prefixes: `feat/` · `fix/` · `ref/` · `chore/`

Issues created from weekly reviews are assigned to GitHub user `Th0dium` by default.

## Spec format

`docs/backlog/todo.<slug>.md` — agent-readable, ≤ 80 lines, drop empty sections (don't pad). Required: **Goal · Files · Acceptance · Verify**. Notes optional.

```
# <title>
**Phase**: <1–4|—> · **Deps**: <slugs|—>

## Goal
<2 sentences: what + why>

## Files
- `path/to/file.ext` (new|edited|deleted|renamed) — <purpose>

## Acceptance
- [ ] <testable claim>
- [ ] NOT: <forbidden behavior or scope boundary>

## Verify
- `<exact command>` → <expected outcome>
- regression: <adjacent items to re-run>

## Notes
<optional — invariants, gotchas, non-obvious order, hidden constraints>
```

- Exact paths and commands; no `<placeholder>` left in finished specs
- One testable claim per Acceptance bullet, no compound clauses
- `NOT:` prefix encodes negative criteria / scope boundaries (replaces a separate "Out of scope")
- Skip Notes entirely if obvious from Files + Acceptance
