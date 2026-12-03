# 02 · UX & Interface Design

**Product:** Perch · **Surfaces:** one PWA, three role experiences

---

## 1. Design principles

1. **Answer "should I walk there?" in 5 seconds.** Live status is the largest element
   on every card. Facts are chips, not prose.
2. **List first, map second.** The map is an enhancement; if tiles fail the product
   still works. (Most competitors invert this and die offline.)
3. **One thumb, one hand, walking.** Primary actions in the bottom 40% of the screen.
   Tab bar + sheets, not hamburger menus.
4. **Show your confidence.** Never display a state without its age and source. "Seats
   free · 8 min ago · 3 reports" beats a confident lie.
5. **Operators get control, not a form.** House rules (min spend, time limit, laptop
   welcome) are the operator's product, not an afterthought field.
6. **Consoles look like tools.** Dense tables, keyboard-first, no marketing chrome,
   separate visual language from the consumer app.
7. **Honest defaults.** Empty, offline, stale, and "no data" states are designed
   first-class — they're the normal state in week one.

## 2. Information architecture

```
/                      Find (list + filters)          ← default landing
/map                   Map + result carousel
/venue/:slug           Venue detail
/venue/:slug/review    Write/edit review (modal route)
/saved                 Saved venues (offline-capable)
/me                    Profile, my reviews, my check-ins, console entry
/login  /signup        Auth (email + password)

/ops                   Operator dashboard (multi-venue)
/ops/venues            My venues
/ops/venues/new        Create/claim venue
/ops/venues/:id        Venue editor (facts, hours, photo, rules)
/ops/venues/:id/offers Offer & promotion manager
/ops/reviews           Reviews inbox (reply)
/ops/analytics         Charts + CSV

/admin                 Overview (metrics + alerts)
/admin/queue           Unified moderation queue
/admin/venues          Venues table (filter by status)
/admin/reviews         Reviews + reports
/admin/offers          Ads, approvals, caps
/admin/users           Users, roles, suspensions
/admin/audit           Audit log
/admin/config          Feature flags, ad kill switch
```

**Navigation model**

| Role | Navigation |
|---|---|
| Guest / user | Bottom tab bar: **Find · Map · Saved · You**. Filters as bottom sheet. |
| Operator | Left sidebar on ≥1024 px, horizontal scroll tabs below; "Console" entry appears in *You* tab once role is granted. |
| Admin | Left sidebar + persistent moderation badge count. Same PWA install, different shell. |

## 3. User surface — screens

### 3.1 `/` Find

```
┌──────────────────────────────────────────┐
│ Perch                    📍 Bloomsbury ▾ │
│ ┌──────────────────────────────────────┐ │
│ │ 🔍 quiet place with power       ⌫    │ │
│ └──────────────────────────────────────┘ │
│ [Filters ⚙ 2] [Open now] [Free seats]    │
│ [Quiet ≥4] [Power ≥3] [Step-free]  →     │
│                                          │
│ 24 places within 1.5 km                  │
│ ┌──────────────────────────────────────┐ │
│ │ ▢ Brit. Library Café    ⭐ Sponsored │ │
│ │   Library · 1.2 km · Open till 18:00 │ │
│ │   ● SEATS FREE  8 min ago · 3 report │ │
│ │   Perch 84   4.6 (12)                │ │
│ │   [wifi 5][power 4][quiet 5][£ drink]│ │
│ └──────────────────────────────────────┘ │
│ ┌──────────────────────────────────────┐ │
│ │ ▢ Wellcome Reading Room  0.9 km      │ │
│ │   ...                                │ │
│ └──────────────────────────────────────┘ │
│                                          │
│  ┌──────┬──────┬───────┬──────┐          │
│  │ Find │ Map  │ Saved │ You  │          │
│  └──────┴──────┴───────┴──────┘          │
└──────────────────────────────────────────┘
```

Behaviour:
- Skeleton cards (3) on first load, never a full-screen spinner.
- Infinite scroll, 12 per page, `?page=` in URL so back-nav restores.
- Pull-to-refresh re-fetches live status only (cheap endpoint).
- Filter chips scroll horizontally; the *Filters* button opens a sheet with all
  facets and a sticky **"Show 24 places"** CTA. Filters are reflected in the URL
  (`?q=&quiet=4&power=3&open=1&free=1&bb=51.52,-0.13,51.53,-0.12`) → shareable.
- Geolocation: request on first interaction, not on load. Denied → postcode field.
- The first sponsored card is separated by a 1px divider and the word "Sponsored"
  in the top-right; it still shows real score and status.

### 3.2 `/map`

```
┌──────────────────────────────────────────┐
│ ← │ 🔍 Search this area        [Filters 2]│
│ ╔══════════════════════════════════════╗ │
│ ║        ●  ●        ●                 ║ │
│ ║   ●         ●            (pin clusters)│ │
│ ║        ●  ◉                          ║ │
│ ╚══════════════════════════════════════╝ │
│ ┌──────────────────────────────────────┐ │
│ │ ▢ British Library Café   1.2 km     │ │
│ │   ● Seats free · 8 min ago    [→]   │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```
- Pins: green = seats free, amber = filling, red = no seats, grey = no reports.
  Shape differs too (filled / half / hollow / dotted) so colour is never the only cue.
- "Search this area" appears after a pan > 200 m; results carousel is horizontally
  swipeable and syncs with the selected pin.
- Leaflet is code-split; if it fails, a banner offers "Show list instead".

### 3.3 `/venue/:slug`

```
┌──────────────────────────────────────────┐
│ ←  [        photo 16:9         ]   ⋯     │
│ British Library Café        ✓ Verified   │
│ Library · 1.2 km · 96 Euston Rd, NW1     │
│ ┌──────────────────────────────────────┐ │
│ │ ● SEATS FREE                         │ │
│ │ Reported 8 min ago · 3 people        │ │
│ │ [ I'm here — report seats ]          │ │
│ └──────────────────────────────────────┘ │
│ Perch 84/100   ●●●●○ 4.6 · 12 reviews    │
│ "Consistently quiet, sockets everywhere" │
│                                          │
│ HOUSE RULES                              │
│ £ Buy a drink      ⏱ 2h limit            │
│ 💻 Laptops welcome · 24 desk seats       │
│                                          │
│ THE DESK FACTS            Venue says     │
│ WiFi    █████ 5            5             │
│ Power   ████░ 4            4             │
│ Quiet   █████ 5            5             │
│ Welcome ███░░ 3            4             │
│ ♿ Step-free   🚻 Toilets   🧻 Accessible │
│                                          │
│ OFFER · Filter coffee £1 after 2pm  [→]  │
│                                          │
│ ⚠ Desk facts are reported by venues and  │
│ visitors, not surveyed by Perch. ...     │
│                                          │
│ [ Directions ]        [ ♡ Save ]         │
└──────────────────────────────────────────┘
```
- "Venue says" column next to crowd ratings = the honesty mechanic. Divergence
  (claim 5 vs crowd 3) is visually obvious and is a moderation signal.
- Opening hours collapse to one line + expandable week table.
- Reviews: 3 shown, "Show all 12", each with axis mini-bars, helpful count, and
  "Response from venue" block.
- Sticky bottom CTA bar on scroll (Directions / Save) — 56 px, safe-area padded.

### 3.4 Check-in sheet

```
┌──────────────────────────────────────────┐
│  How's it looking right now?          ✕  │
│  British Library Café                    │
│                                          │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐     │
│  │  ●●●    │ │  ●●○    │ │  ○○○    │     │
│  │ Seats   │ │ Filling │ │  Full   │     │
│  │  free   │ │   up    │ │         │     │
│  └─────────┘ └─────────┘ └─────────┘     │
│  Optional note: "back corner by windows" │
│  ┌────────────────────────────────────┐  │
│  │        Report seats free           │  │
│  └────────────────────────────────────┘  │
│  Anonymous · 1 report per 30 min         │
└──────────────────────────────────────────┘
```
- Optimistic: sheet closes instantly, the venue card's pill animates to the new
  state, toast "Thanks — reported 3 min ago · **Undo**" (5 s).
- Offline: toast "Saved — we'll send it when you're back online", queued with
  idempotency key, `Pending updates (1)` chip in `/me`.

### 3.5 Review composer (`/venue/:slug/review`)

```
┌──────────────────────────────────────────┐
│ ←  Review British Library Café           │
│ Overall          ★ ★ ★ ★ ☆   4           │
│ WiFi             ●●●●○  4                │
│ Power            ●●●●●  5                │
│ Quiet            ●●●●●  5                │
│ Welcomed         ●●●○○  3                │
│ When did you visit?  [ Nov 2026 ▾ ]      │
│ Did you buy anything? [ £4.20 ]          │
│ ┌──────────────────────────────────────┐ │
│ │ What should the next person know?    │ │
│ │                                      │ │
│ └──────────────────────────────────────┘ │
│ 412 / 2000        [ Post review ]        │
└──────────────────────────────────────────┘
```
- Axis sliders are segmented 1–5 buttons (thumb-friendly, works with keyboard,
  `role="radiogroup"`), not drag sliders — dragging is unusable one-handed.
- Validation inline, `aria-describedby` on errors, disabled submit with reason.
- Editing an existing review pre-fills and changes the CTA to "Update review".

### 3.6 `/saved` and `/me`

`/saved`: same cards as Find, with a persistent amber banner when served from cache:
*"Offline — showing venues saved on this device. Last updated 14:02."*
`/me`: display name, email, role badges, my reviews (edit), my check-ins, saved count,
*Sign out*, and — if role allows — **Operator console** / **Admin console** links.
Reviewers can delete their own review (confirm dialog, reason not required).

### 3.7 Auth

Email + password, single screen with a mode toggle. Errors: generic for login
("Email or password is incorrect"), specific for signup ("That email already has an
account — sign in instead"). No social login in the hackathon build (documented).

## 4. Operator console

### 4.1 `/ops` dashboard

```
┌──────────┬──────────────────────────────────────────────────┐
│ Perch ▸  │  Bloomsbury Coffee House ▾        [View public]  │
│ Overview │  ┌────────┬────────┬────────┬────────┐           │
│ Venues   │  │ Views  │ Check- │ Saves  │ Offer  │           │
│ Offers   │  │ 1,204  │ ins 87 │  142   │ CTR 6% │           │
│ Reviews  │  └────────┴────────┴────────┴────────┘           │
│ Analytics│  Live now: ● SEATS FREE (2 reports, 6 min)       │
│          │  ┌────────────────────────────────────────────┐  │
│          │  │ ⚠ Listing completeness 78%                 │  │
│          │  │   + Add opening hours   + Add 2 photos      │  │
│          │  └────────────────────────────────────────────┘  │
│          │  Needs you: 2 reviews awaiting reply, 1 offer   │
│          │  expiring in 3 days                             │
└──────────┴──────────────────────────────────────────────────┘
```

### 4.2 `/ops/venues/:id` editor

Two-column on desktop, stacked on mobile. Sections: **Basics** (name, category,
description, photo), **Location** (address + draggable map pin + "confirm the pin
matches the door"), **Hours** (7 rows + "copy Monday to weekdays"), **House rules**
(buy-in toggle → min spend, time limit, desk seats, seat tip), **Desk facts** (four
1–5 selectors with the "what does 1 mean" helper), **Accessibility** (step-free,
accessible toilet), **Offers**.

- Autosave every 800 ms of idle with a "Saved · just now" indicator; explicit
  "Publish changes" when the venue is `pending` and this is the first publish.
- Every change to a published venue writes an audit row and shows a subtle
  "Public listing updated" toast (transparency with admins).
- Blocked states: `pending` shows a banner "Awaiting review — usually within 24 h";
  `suspended` shows the admin's reason.

### 4.3 `/ops/venues/:id/offers`

Table of offers: title, window, status pill, impressions, clicks, CTR. **Create
offer** form (title ≤60 chars, body ≤200, CTA URL, start/end). A separated toggle
**"Promote in search (sponsored)"** which states: *paid, admin-approved, max 1 per 10
results, always labelled, never affects your rating*, and moves the request to
`pending_review`.

### 4.4 `/ops/reviews`

Inbox of reviews for owned venues, newest first, filter unread/unanswered. Each row
expands to the review with a reply box (≤600 chars, one public reply, editable). Copy
guidance: *"Reply to the content, not the rating. Do not offer incentives in
exchange for review changes."*

## 5. Admin console

### 5.1 `/admin/queue` — the main screen

```
┌───────────────────────────────────────────────────────────────┐
│ Queue  (7)          [Venues 3][Claims 1][Reviews 2][Ads 1]   │
│ ┌───────────────────────────────────────────────────────────┐ │
│ │ ⚑ REVIEW · 3 reports · 2h ago                    [ ⋯ ]    │ │
│ │ Bloomsbury Coffee House — ★1 "Rude and the wifi..."       │ │
│ │ by maya@… (14 reviews, 0 previous hides)                  │ │
│ │ Reported for: spam ×2, inaccurate ×1                      │ │
│ │ [ Hide ]  [ Keep ]  [ Delete ]  [ View venue → ]          │ │
│ ├───────────────────────────────────────────────────────────┤ │
│ │ ◆ VENUE CLAIM · 5h ago                                    │ │
│ │ Senate House Library claimed by priya@city.ac.uk          │ │
│ │ Email domain matches venue website ✓  [ Approve ] [ Reject]│ │
│ └───────────────────────────────────────────────────────────┘ │
│ Shortcuts: J/K move · A approve · R reject · X hide · / search│
└───────────────────────────────────────────────────────────────┘
```
- Sorted oldest-first (prevents starvation), with a "reported 3+ times" priority band.
- Approve/reject requires a reason for rejections (dropdown + free text), stored on
  the record and shown to the submitter.
- Bulk actions on the venues/reviews tables.

### 5.2 `/admin/venues`, `/admin/users`, `/admin/config`

Dense tables: search, status filter chips, row → side drawer with all fields, role
chips, audit trail for that entity. `config` exposes typed switches:

| Key | Type | Default |
|---|---|---|
| `sponsored_per_page` | int | 1 |
| `ads_enabled` | bool | true |
| `auto_hide_report_threshold` | int | 3 |
| `checkin_decay_minutes` | int | 90 |
| `require_venue_approval` | bool | true |
| `max_search_radius_m` | int | 10000 |

`/admin/audit` is read-only, filterable by actor/action/target/date.

## 6. Visual language

**Consumer:** warm, calm, utilitarian. **Consoles:** cool, dense, information-first.

| Token | Value |
|---|---|
| Ink / body / muted | `#0B1220` / `#334155` / `#64748B` |
| Canvas / surface / line | `#F8FAFC` / `#FFFFFF` / `#E2E8F0` |
| Brand (CTA, links) | `#4338CA` (hover `#3730A3`) |
| Free | text `#15803D`, bg `#DCFCE7` |
| Filling | `#B45309` / `#FEF3C7` |
| Full | `#B91C1C` / `#FEE2E2` |
| Unknown | `#475569` / `#F1F5F9` |
| Sponsored / Verified | `#7C3AED` outline / `#0369A1` outline |
| Radius | 8 (chip) / 12 (card) / 20 (sheet) |
| Shadow | `0 1px 2px rgb(15 23 42 / .06)`, elevated `0 8px 24px -8px rgb(15 23 42 / .16)` |
| Spacing | 4 pt grid (4/8/12/16/24/32) |
| Type | Inter var + system fallback; 12/13/15/17/20/28/34; tracking `-0.01em` on display |
| Motion | 120 ms ease-out for chips/pills, 220 ms for sheets; disabled under `prefers-reduced-motion` |

**Dark mode:** P1, not P0. Tokens are CSS variables so it's a one-file change if time
permits.

## 7. Component inventory

| Component | Key states |
|---|---|
| `VenueCard` | default, sponsored, saved, live ×4, skeleton, offline-stale |
| `AvailabilityPill` | free / filling / full / unknown × high/medium/low confidence; `aria-label` = "Seats free, reported 8 minutes ago by 3 people" |
| `AttrChip` | value 1–5, missing, filter-active, operator-declared variant |
| `ScoreRing` | rated ≥3, "New", loading |
| `AxisBar` | crowd value + optional operator marker (tick on the bar) |
| `FilterSheet` | closed, applied(n), dirty (CTA "Show n places") |
| `CheckinSheet` | idle, submitting, success, error, queued-offline |
| `ReviewForm` | empty, dirty, invalid, submitting, edit-mode |
| `Table` (console) | sortable, filtered, empty, loading, bulk-selected |
| `StatusBadge` | draft/pending/published/rejected/suspended/archived |
| `Toast` | info, success+undo, error, offline-queued |
| `EmptyState` | no results (with filter reset), no reviews, no saves, offline |
| `ModerationRow` | review/claim/venue/ad variants |

## 8. Copy deck (use verbatim)

| Context | Copy |
|---|---|
| Hero (install/onboarding, 1 slide) | "Know before you walk." / "Live seat reports from people working there now." |
| Empty search | **"Nothing matches yet."** "Try widening the radius or dropping a filter. Two filters are on." |
| No live data | **"No recent reports."** "Be the first to say whether there's a seat — it takes one tap." |
| Stale/offline | **"Offline."** "Showing what was saved on this device. Last updated {time}." |
| Check-in success | **"Thanks — reported."** "{3} people have reported in the last hour." + Undo |
| Check-in rate-limited | "You reported this place 12 minutes ago. You can update it in 18 minutes." |
| Perch Score tooltip | "Averaged from visitor ratings for WiFi, power, quiet and welcome. Shown after 3 reviews." |
| Operator claim submitted | **"Claim sent."** "We check ownership by hand — usually within a day. You'll get an email." |
| Operator reject notice | **"Listing not approved."** "Reason: {reason}." "You can edit and resubmit." |
| Sponsored disclosure | "Sponsored · paid placement. Doesn't affect ratings." |
| Review report | **"Thanks for flagging."** "A human will look at this. We won't tell the author who reported it." |
| Destructive | "Delete this review? This can't be undone. The venue's score will update." |
| Error (generic) | "That didn't save. Your text is still here — try again." |
| Accessibility disclaimer | "Accessibility details are declared by the venue, not audited by Perch." |

Tone: plain, specific, no exclamation marks, no "Oops!", no emoji in system messages.

## 9. Accessibility checklist (WCAG 2.2 AA)

- [ ] All interactive targets ≥ 44×44 px, ≥ 8 px apart.
- [ ] Contrast ≥ 4.5:1 text / ≥ 3:1 UI; the four status colours are *also* encoded
      by fill pattern + label text.
- [ ] Every pill has a full sentence `aria-label` (age + count included).
- [ ] Sheets trap focus, restore focus to the trigger, close on `Esc`, labelled by title.
- [ ] Segmented axis controls are `role="radiogroup"` with arrow-key support.
- [ ] Form errors: `aria-invalid` + `aria-describedby`, announced in a live region.
- [ ] Toasts in `role="status"`; the undo action reachable by keyboard.
- [ ] Map has a text alternative: adjacent list + "Show list instead" button.
- [ ] Focus visible (`2px` brand ring, `2px` offset) on all consoles; skip-to-content link.
- [ ] `prefers-reduced-motion` disables sheet/pill transitions.
- [ ] Zoom to 200% without horizontal scroll; reflow at 320 px width.
- [ ] Semantic landmarks (`header/nav/main/footer`), one `h1` per screen.

## 10. UX decisions & rejected alternatives

| Decision | Alternative rejected | Why |
|---|---|---|
| List-first home | Map-first (citymapper/airbnb style) | Offline resilience; faster first paint; scanning beats panning on a phone |
| 3-state check-in | 5-point busyness slider | Ambiguity kills contribution rate; 3 states are unambiguous and fast |
| Segmented 1–5 ratings | Star drag / sliders | One-handed accuracy, keyboard support, no accidental values |
| Bottom sheet filters | Full-page filter screen | Keeps results visible behind the sheet → users see counts change |
| One review per user per venue (edit) | Unlimited reviews | Prevents score farming; edit history still preserved |
| Operator claim = human review | Instant self-serve publishing | Public-sector venues need sign-off; fake claims are the #1 trust risk |
| Same PWA for consoles | Separate admin SPA | Saves ~4 hours of build time; role-gated routes are enough |
| Show "Venue says" beside crowd rating | Blend into one score | Blending hides disagreement, which is exactly the useful signal |

## 11. Responsive breakpoints

| Width | Behaviour |
|---|---|
| < 640 | Single column, tab bar, sheets, sticky CTA. Cards full-bleed with 16 px gutters. |
| 640–1023 | 2-column card grid, tab bar retained, filter rail collapses to chips. |
| ≥ 1024 | User app: 3-column grid, 320 px filter sidebar, sticky map toggle. Consoles: fixed 240 px sidebar, tables with all columns. |
| ≥ 1440 | Max content width 1280 px, console tables gain secondary columns. |
