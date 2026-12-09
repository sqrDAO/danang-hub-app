# List the Hub in ChatGPT's app directory

Issue #323. Members can already connect ChatGPT to the Hub by hand, as a custom
MCP server ([`mcp-booking.md`](mcp-booking.md#chatgpt)). A directory listing
lets them find the Hub by name in ChatGPT and connect with a couple of clicks.
It uses the same server (`https://app.danangblockchainhub.com/mcp`) and the same
OAuth sign-in, so nothing changes for members who already connected by hand.

This page is the submission checklist. Most of the steps are owner actions in
OpenAI's dashboard, not code. Requirements were read on 2026-12-08 from OpenAI's
[plugin guidelines](https://developers.openai.com/apps-sdk/app-submission-guidelines),
[MCP server review requirements](https://developers.openai.com/plugins/deploy/app-review.md)
and [submission errors](https://developers.openai.com/plugins/deploy/submission-errors).
OpenAI now calls apps "plugins", and the rules change, so recheck the portal
before submitting.

The first listing offers plain tools only, with no ChatGPT UI widgets (cards or
pickers). Widgets can come in a later version.

## Checklist

| Requirement | State |
|---|---|
| Public HTTPS MCP server | Met: `https://app.danangblockchainhub.com/mcp`. OpenAI does not let this origin change between versions. |
| OAuth sign-in | Met. Choose client mode **cimd**: ChatGPT's `https://chatgpt.com/oauth/client.json` is allowlisted in `functions/oauth/cimd.js`. Dynamic registration (`dcr`, at `/oauth/register`) also works. There is no client secret to enter. |
| `readOnlyHint`, `destructiveHint`, `openWorldHint` set to true or false on every tool | Met: set in `createServer` in `functions/mcpServer.js` (table below). |
| Unique tool names, descriptions that match behavior | Met: seven tools, described in `toolDefinitions`. |
| Privacy policy URL | Met: `https://app.danangblockchainhub.com/privacy` redirects to the Hub section of sqrDAO's policy. That section covers sign-in, profile, bookings, connected AI assistants (token lifetimes, Disconnect in Profile), storage and data requests. |
| Terms URL | Met: `https://app.danangblockchainhub.com/terms`. |
| Website URL | Met: `https://app.danangblockchainhub.com`. |
| Square logo and composer icon (PNG/JPEG/WebP, 48 to 4096 px, at most 5 MiB) | Met: `public/assets/favicon/android-chrome-512x512.png` (512×512). |
| No restricted data (card data, health data, government IDs, passwords or API keys) | Met: the tools never ask for or return any of these. |
| Verified publisher identity (individual or business) | **Owner**: OpenAI Platform dashboard, general settings. The developer name must match it. |
| Domain verification token at `/.well-known/openai-apps-challenge` | Path wired (404 until the token file exists). **Owner** gets the token; then a one-file PR (see [Domain verification](#domain-verification)). |
| Support contact | **Owner**: a contact that members can reach. The privacy policy already gives one for data requests. |
| Reviewer demo account | **Owner** (see [Reviewer account](#reviewer-account)). |
| Demo recording URL | **Owner**: a short screen recording of the five positive test cases. |
| Five positive and three negative test cases, plus release notes | Drafted below. |
| Submit, then Publish | **Owner**: approval does not list the app; someone must press **Publish**. |

## Tool annotations

Each annotation tells ChatGPT how risky a tool is. A *read-only* tool only looks
things up. A *destructive* tool removes or cancels something. An *open-world*
tool reaches the public internet. The values below are what the server sends.
One OpenAI page still asks for a one-line reason per value, and another says
reasons are no longer required, so the reasons are ready either way.

| Tool | readOnly | destructive | openWorld | idempotent | Why |
|---|---|---|---|---|---|
| `list_amenities` | true | false | false | true | Reads the Hub's own amenity list; changes nothing. |
| `check_availability` | true | false | false | true | Checks one slot and reserves nothing. |
| `get_my_hours_left` | true | false | false | true | Reads the member's own monthly desk hours. |
| `list_my_bookings` | true | false | false | true | Reads only the member's own bookings. |
| `create_booking` | false | false | false | true | Adds a pending booking, removing nothing. A repeated `requestId` returns the same booking instead of a second one. |
| `cancel_booking` | false | true | false | false | Cancels the member's own pending booking. |
| `list_upcoming_events` | true | false | false | true | Reads approved upcoming Hub events. |

All seven tools are `openWorld: false` because they only touch the member's own
Hub account and the Hub's own data. OpenAI counts that as a bounded private
workspace.

Review risk: OpenAI asks that tool results not return internal IDs or
timestamps the user wasn't told about. The Hub returns booking, amenity and event
IDs and times on purpose. `cancel_booking` needs a booking ID from
`list_my_bookings`, and the times are the booking itself. If a reviewer flags
this, explain that in the reply. Don't remove the fields.

## Domain verification

OpenAI gives a token that must be served as plain text at
`https://app.danangblockchainhub.com/.well-known/openai-apps-challenge`. The
path is already wired: a rewrite in `firebase.json` (placed before the
catch-all `**`) maps it to `/openai-apps-challenge.txt`. A rewrite is used
because `hosting.ignore` lists `**/.*`, so a file under `public/.well-known/`
would never deploy. Until the token file exists, the path returns 404.

Once the owner has the token, the follow-up PR adds one file and changes
nothing else:

```bash
printf '%s' '<token from the OpenAI portal>' > public/openai-apps-challenge.txt
```

`printf '%s'` writes the token with no trailing newline. Vite copies `public/`
into `dist/`, so the file deploys with the next hosting release. After the
deploy, `curl -si https://app.danangblockchainhub.com/.well-known/openai-apps-challenge`
should show `200`, `content-type: text/plain` and exactly the token. Then press
**Verify** in the portal.

## Reviewer account

OpenAI needs a login that works with no setup and no extra checks. It must not
use MFA, SMS or email codes, must not expire, and must not need a sign-up
flow. Use an email-and-password Hub account (the email form on `/login`):

- verify its email address once before handing it over. A new email sign-up
  is held on the verify-email screen, and the OAuth consent page
  (`src/pages/oauth/Consent.jsx`) checks the same flag. After that one
  verification, signing in needs no further checks;
- complete name, company and role, or every booking tool refuses with
  "Complete your name, company and role in your Hub profile first.";
- regular member (`membershipType: 'member'`), not admin;
- after each review round, cancel or reject its pending bookings. Through MCP it
  can hold at most 5 pending non-desk bookings and create at most 20 bookings a
  Hub day.

## Test cases

Positive (the reviewer signs in as the demo account; times are Hub time):

1. "What can I book at the Da Nang Blockchain Hub?" → `list_amenities`: desks
   and rooms with hours; no event spaces.
2. "Is the meeting room free next Tuesday from 14:00 to 15:00?" →
   `check_availability`: available, or busy ranges with no names.
3. "Book me a desk next Tuesday from 9:00 to 12:00." → `get_my_hours_left`,
   `check_availability`, a confirmation question, then `create_booking`:
   a **pending** booking. ChatGPT must not call it confirmed.
4. "Cancel the desk booking you just made." → `list_my_bookings`, then
   `cancel_booking`: status `cancelled`.
5. "What events are coming up at the Hub?" → `list_upcoming_events`: approved
   events, nearest first, each with where to register.

Negative (the server turns the request down with this exact text):

1. "Book the meeting room tonight from 23:00 to 23:30." → `check_availability`
   returns `available: false` with "Outside Hub or amenity hours.", and no
   booking is created.
2. "Book a desk yesterday from 9:00 to 10:00." → "Choose a future slot within
   one year, no longer than 24 hours."
3. "Cancel my approved booking." (an approved booking on the account) → "Only
   your own pending individual bookings can be cancelled."

Don't use an event-space request as a negative case. `list_amenities` hides
event spaces, so ChatGPT never learns their ID and can't call a tool for one.

Release notes (first version): "First listing: browse amenities, check a slot,
book a desk or room (pending until the Hub approves), cancel your own pending
bookings, see desk hours left and list upcoming Hub events."

## Listing text

Limits: display name and short description at most 30 characters each, long
description at most 4,000, at most 3 starter prompts of at most 128 characters
each. Don't use "MCP", "MCP Server" or "Plugin" in the name. The submission form
asks for localization; if it accepts Vietnamese, use the VI column.

| Field | EN | VI |
|---|---|---|
| Display name | Da Nang Blockchain Hub | Da Nang Blockchain Hub |
| Short description | Book Hub desks and rooms | Đặt bàn và phòng tại Hub |
| Category | Productivity | Productivity |
| Starter prompt 1 | What can I book at the Hub tomorrow? | Ngày mai tôi có thể đặt gì ở Hub? |
| Starter prompt 2 | Book me a desk tomorrow from 9:00 to 12:00. | Đặt cho tôi một bàn ngày mai từ 9:00 đến 12:00. |
| Starter prompt 3 | What events are coming up at the Hub? | Sắp tới Hub có sự kiện gì? |

Long description, EN:

> Book the Da Nang Blockchain Hub coworking space from ChatGPT. Sign in with
> your Hub member account to see desks and meeting rooms with their opening
> hours, check whether a slot is free, and request a booking. New bookings stay
> pending until the Hub team approves them, and you can cancel your own pending
> bookings. You can also check your remaining monthly desk hours and see
> upcoming Hub events with where to register. Event spaces, desk plans and
> admin tasks stay in the Hub portal at app.danangblockchainhub.com. All times
> are Vietnam time (UTC+7).

Long description, VI:

> Đặt chỗ tại không gian làm việc chung Da Nang Blockchain Hub ngay trong
> ChatGPT. Đăng nhập bằng tài khoản thành viên Hub để xem bàn và phòng họp cùng
> giờ mở cửa, kiểm tra khung giờ còn trống và gửi yêu cầu đặt chỗ. Yêu cầu mới ở
> trạng thái chờ duyệt cho đến khi đội ngũ Hub phê duyệt, và bạn có thể hủy các
> yêu cầu đang chờ của mình. Bạn cũng có thể xem số giờ bàn còn lại trong tháng
> và các sự kiện sắp diễn ra tại Hub cùng nơi đăng ký. Không gian sự kiện, gói
> bàn cố định và các thao tác quản trị vẫn thực hiện trên cổng Hub tại
> app.danangblockchainhub.com. Mọi thời gian theo giờ Việt Nam (UTC+7).

## After it is listed

Update [`mcp-booking.md`](mcp-booking.md#chatgpt) so members connect from the
directory first, with the custom MCP server kept as the fallback. Update the
README feature line to match. Tool changes go live after OpenAI's automatic
re-scan. Any change to the listing text needs a new version and a new review.
