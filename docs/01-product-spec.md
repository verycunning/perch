# 01 · Product Spec

**Product:** Perch · **Version:** 0.1 (hackathon) · **Owner:** Charles · **Last updated:** 3 Dec 2026

---

## 1. One-liner

**Perch finds you a free place to sit and work, right now, within walking distance.**

Elevator version: *"It's Waze for desks. Cafés, libraries and public buildings
declare their rules; the crowd reports whether a seat is actually free."*

## 2. The problem

There is no shortage of free desks in a city. There is a shortage of **certainty**.

Before leaving the house, a remote worker must resolve three unknowns, and every
existing tool fails at least two:

1. **Availability now.** Google's "Popular times" is a population average for a
   whole venue, not "is there a free table". Nobody tells you it's a wall of
   laptops at 11am.
2. **Welcome.** Is lingering for two hours with one flat white acceptable? Is there
   a minimum spend? Is there a 60-minute limit? This lives in the heads of staff.
3. **Workability.** WiFi strength, socket density, noise, table height, step-free
   access. Reviews cover these inconsistently, buried in prose about cake.

Consequence: people default to the same three places they know, overpay for
co-working, or go home. Public buildings — libraries, museum cafés, hotel lobbies,
council atria — sit half-empty because nobody knows they're an option.

**Insight:** the product isn't a directory, it's a **confidence layer**. Every
feature must help a user answer *"should I walk there?"* in under 10 seconds.

## 3. Four pillars

| # | Pillar | Why it differentiates |
|---|---|---|
| **P1** | **Structured desk facts** — 4 axes (WiFi, Power, Quiet, Welcome) on the same 1–5 scale for operators *and* reviewers, plus hard facts (min spend, time limit, step-free) | Comparable, filterable, doesn't rot into prose. Google can't do this. |
| **P2** | **Live availability signal** — one-tap crowd check-in, 90-min half-life, confidence from report count | Turns a static listing into a decision. This is the "wow" in the demo. |
| **P3** | **Operator-claimed listings** — the venue owns its page: hours, house rules, offers | Fixes staleness at the source and gives us a business model. |
| **P4** | **Trust** — verified badge, moderation queue, review eligibility rules, labelled ads | Reviews are worthless without this; also the admin interface's raison d'être. |

## 4. Personas

### Maya — 26, hybrid product designer (primary user)
Two days a week at home in a flat share with a bad desk. Wants to work near a
client meeting in Bloomsbury for 3 hours. *"I don't need a coworking membership, I
need to know the café on the corner has a free table and a socket and won't hate me
by 2pm."*
- Mobile, one hand, walking. Tolerates no loading spinners while on 4G in a basement.
- Values: quiet > power > wifi > price. Will trade a £3 coffee for a guaranteed seat.

### Tom — 34, owner of an independent café (primary operator)
Half his afternoon covers sit empty; morning is rammed. He'd love the 2–4pm trade but
worries about laptop campers blocking paying lunch customers. *"If I could say
'free after 2pm, buy a coffee, no calls' I'd get the afternoon back."*
- Time-poor, on his phone, between services. Will not fill in a 20-field form.
- Wants: control over his house rules, and to know it worked (impressions → visits).

### Priya — 41, estates manager, council-run public library (secondary operator)
Runs 4 buildings with free desks that the public doesn't know about. Under pressure to
justify footfall. *"We have 60 desks and a beautiful atrium. Tourists find us; remote
workers don't."*
- Desktop, needs a printable/exportable summary and someone to approve her listings
  (public-sector comms sign-off) — hence a claim/approval flow, not instant publish.

### Sam — 29, community operations (admin)
Runs the marketplace. Reviews flagged content, verifies who really owns a venue,
keeps sponsored slots honest, watches the north-star metric. *"One fake review
network or one dangerous 'free desk' listing and we lose the trust that is the whole
product."*
- Desktop. Needs queues, not dashboards full of vanity charts.

## 5. Glossary (use these words in code and UI)

| Term | Meaning |
|---|---|
| **Venue** | A physical place with seats (café, library, lobby, coworking, museum, hall). |
| **Desk fact** | Structured attribute: `wifi`, `power`, `quiet`, `welcome` (1–5), plus booleans/flags (`buy_in_required`, `step_free`, `time_limit_minutes`). |
| **Perch Score** | 0–100 derived from review axis means. Shown only at ≥3 reviews, otherwise "New". |
| **Check-in** | A timestamped availability report: `seats_free` / `filling_up` / `no_seats`. |
| **Live status** | The current derived availability band + confidence, from check-ins in the last 90 min. |
| **Claim** | An operator's request to manage a venue. Approved by a human (admin or auto-verified email domain match). |
| **Offer** | Free, time-boxed perk published by an operator ("filter coffee £1 after 2pm"). Organic. |
| **Sponsored** | Paid placement, always labelled, capped. Never alters ratings. |
| **Verified** | Identity/ownership checked by admin. A trust badge, *not* a ranking boost. |
| **Report** | A user flag on content (venue, review, offer, user). |

## 6. Requirements (MoSCoW)

### 6.1 User — Must (P0)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| U-01 | Search venues by location | Given a location (geolocation, postcode, or map centre), returns venues within a radius (default 1.5 km, max 10 km), nearest-relevant first. Works with location permission denied → falls back to manual postcode/city entry. |
| U-02 | Filter by desk facts | Filters: category, `buy_in_required=false`, `step_free`, min `wifi`/`power`/`quiet` ≥ N, `open_now`, `has_live_seats`. Filters apply without full page reload; result count shown; filter state survives back-navigation and is shareable via URL. |
| U-03 | Venue detail | Shows name, photo, address, distance, live status, Perch Score, all desk facts, house rules (min spend, time limit), opening hours ("Open until 18:00"), offers, reviews, and a prominent *Check in* + *Get directions* CTA. |
| U-04 | See live availability | Status derived from check-ins ≤90 min old. Displays band, human-readable age ("8 min ago"), and confidence ("3 people"). Null state is explicit: "No recent reports — be the first". |
| U-05 | Check in | One tap, 3 states, optional note, ≤2s optimistic UI, undo for 5s. Rate-limited to 1 per venue per 30 min per user. Works offline (queued). |
| U-06 | Review a venue | Requires an authenticated account. 1–5 overall + 4 axis ratings + text (≥20 chars) + optional visit date/spend. One active review per user per venue (re-submit = edit). |
| U-07 | Map view | Pins coloured by live status; tap pin → preview card; "search this area"; graceful when tiles fail to load (list still usable). |
| U-08 | Save venues | Toggle save from card or detail; `/saved` lists them with cached live status and works offline. |
| U-09 | Auth | Sign up / sign in with email + password (hackathon-grade), session persists 30 days, logout everywhere. Guest can browse everything except write actions. |
| U-10 | Report content | Report a venue/review/offer with a reason. Confirmation, no public attribution. |
| U-11 | Installable + offline | Installable PWA (manifest + SW). Cold-start offline shows app shell + last cached search + saved venues with a staleness banner. |

### 6.2 Operator — Must (P0)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| O-01 | Claim or create a venue | Search existing venues → claim, or create new (name, address, coords via map pin, category). Enters `pending` for admin review; claimer sees status. Public-sector venues can note "requires comms approval". |
| O-02 | Edit venue desk facts | Full editor: description, photo (R2 upload), hours per weekday, 4 declared axes, hard facts (`buy_in_required`, `min_spend_gbp`, `time_limit_minutes`, `desk_seats`, `step_free`, `accessible_toilet`), "seat tip" free text. Autosave draft; changes to a published venue go live immediately but are audit-logged. |
| O-03 | Publish offers / adverts | Create an offer with title, body, CTA, start/end. Offers are organic. A separate "Promote" flow requests a **sponsored slot** (paid, admin-gated, labelled). Operator sees status: `pending_review` → `active` → `expired`. |
| O-04 | Respond to reviews | One public reply per review, editable, marked "Response from {venue}". Cannot delete or edit reviews. |
| O-05 | Dashboard | Per-venue: views, check-ins, saves, directions clicks, offer impressions/clicks, current live status, unread review replies due, listing completeness score with nudges. |
| O-06 | Manage multiple venues | One account can own/manage several (council use case); venue switcher. |

### 6.3 Admin — Must (P0)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| A-01 | Moderation queue | Unified queue of pending venues, claims, flagged reviews/offers sorted by age & report count. One-click approve / reject (with reason) / hide. Keyboard-navigable. |
| A-02 | Venue lifecycle control | Approve, reject, suspend (with reason shown to operator), archive, edit any field, verify/unverify, set `featured_weight`. |
| A-03 | Review moderation | Hide/restore (reason required, logged), delete, view author history & report count. Auto-hide at 3 reports pending review. |
| A-04 | Ad control | Approve/reject sponsored requests, pause live ones, set global caps (`sponsored_per_page`), view impressions/clicks. |
| A-05 | User & role management | Search users, grant/revoke `operator` and `admin`, suspend accounts (blocks writes, keeps content), soft-delete. |
| A-06 | Platform metrics | DAU/WAU, venues by status, check-ins/day, review velocity, claims pending, report backlog, top searched areas. |
| A-07 | Audit log | Every privileged action recorded with actor, target, before/after summary, timestamp. Read-only view with filters. |

### 6.4 Should (P1)

| ID | Requirement |
|---|---|
| S-01 | Attribute-based "vibe" search — "quiet place with power for 2 hours" parsed to filters (keyword→filter map, no LLM needed). |
| S-02 | Route/walk time via OSM (`/directions` deep link to Google/Apple Maps — no routing engine). |
| S-03 | Operator analytics chart (7/30-day) + CSV export. |
| S-04 | Photo gallery per venue (up to 5), moderated. |
| S-05 | "Popular times" heatmap from our own check-in history (zero-day: shows "not enough data yet"). |
| S-06 | Shareable venue card (Web Share API + OG image). |
| S-07 | Accessibility-first filter row surfaced by default (step-free + accessible toilet). |
| S-08 | Email digest for operators ("3 new reviews, 42 check-ins this week"). |

### 6.5 Could (stretch — only if ahead)

- Multi-city / postcode dataset import from OSM (`amenity=cafe`) to seed coverage.
- Trust tiers for reviewers (weighted ratings by historical helpfulness).
- "Squad" feature: share a live desk with a link, colleagues see it.
- Push notifications: "A seat just freed up at a saved venue".
- Booking/hold-a-desk for 15 min (needs operator real-time confirmation — out of scope).

### 6.6 Won't (explicit non-goals)

Excluded to protect the 30 hours: reservations/booking, payments or deposits,
desk-level (seat) granularity, indoor floor plans, occupancy sensors/APC integration,
native iOS/Android apps, real-time chat, internationalisation, a full CMS, an ML
recommender.

## 7. Domain rules (precise — implement exactly)

### 7.1 Desk facts

Both operators and reviewers score four axes on the **same 1–5 scale**. This is
deliberate: one taxonomy, comparable, filterable, and it makes the operator's claim a
prediction the crowd can confirm or contradict.

| Axis | 1 | 3 | 5 |
|---|---|---|---|
| `wifi` | unusable | fine for email | fast, no captive portal nonsense |
| `power` | assume dead battery | some sockets, share | socket at most seats |
| `quiet` | can't take a call, loud music | background hum | library-quiet |
| `welcome` | you'll be glared at after 40 min | fine if you keep ordering | laptops explicitly encouraged |

Hard facts: `buy_in_required`, `min_spend_gbp`, `time_limit_minutes`, `desk_seats`
(how many laptop-suitable seats), `step_free`, `accessible_toilet`, `has_toilets`.

### 7.2 Perch Score

```
axisMean(a)   = AVG(axis) over published reviews
perchScore    = round( 20 * mean(wifiMean, powerMean, quietMean, welcomeMean) )   # 0–100
```

- Displayed only when `review_count >= 3`; otherwise show **"New"** with the axis chips
  that exist.
- Operator-declared axes are shown separately and always labelled *"Venue says"* —
  never mixed into the score. A score computed from operator claims would be
  self-reported marketing; the score must be crowd-earned.
- Rounded to nearest integer; a tooltip explains the formula in one sentence.

### 7.3 Live availability

```
window      = 90 minutes
reports     = check-ins for venue where created_at > now - window
latest      = most recent report
count30     = reports in last 30 min
confidence  = high    if count30 >= 2 and the top-2 states agree
            = medium  if count30 == 1
            = low     if only reports 30–90 min old
if no reports -> status = 'unknown'      ("No recent reports")
else          -> status = latest.state   ("Seats free · 8 min ago · 3 reports")
```

- Display strings: band label + `{age}` + confidence qualifier. Never show a bare
  green dot: age is part of the claim.
- Operator check-ins are stored with `source='operator'` and labelled
  *"Reported by the venue"* so users can discount them.
- Staleness: after 90 min, decay to `unknown`. No "last known" ghost states.

### 7.4 Review eligibility & integrity

- Auth required; one review per user per venue (unique index). Editing resets
  `status` to `published` and bumps `updated_at`.
- `body` min 20 chars, max 2000; profanity/URL-spam heuristics at write time
  (link stripper + blocklist) — keep it dumb, admin catches the rest.
- Reviewing a venue you have never checked into is allowed (we can't verify
  presence), but the UI nudges: *"Check in first so others know you were there."*
- Auto-hide at **3 distinct reports** → `status='hidden'`, listed for admin with
  reason. Restore is one click.
- Operators may reply once, cannot edit/delete/hide reviews. Ever.
- Ratings by the venue's own members are blocked (server-side check on `venue_members`).

### 7.5 Venue lifecycle

```
 draft ──submit──> pending ──approve──> published ──suspend──> suspended
                     │                     ▲                     │
                     └──reject──> rejected └──────reinstate──────┘
   any state ──archive──> archived        published ──admin edit──> published (audit)
```

Only `published` venues appear in search. `suspended` shows a public "temporarily
unavailable" notice to the operator only. Rejection requires a reason string shown to
the operator.

### 7.6 Claim lifecycle

```
user requests claim ──> operator_pending ──admin approve──> venue_members row inserted
                              │                             (role: owner|manager)
                              └──reject (reason)──> rejected
```
Auto-approve only if the claimant's email domain matches the venue's website domain
*and* the venue is unclaimed and has no reviews yet. Otherwise always human review.
One `owner` per venue; additional claimants become `manager`.

### 7.7 Offer & sponsored policy (ethics, not just mechanics)

- **Offers** are free and organic; they appear on the venue card and detail page.
- **Sponsored slots** are paid placement in search results. Rules, enforced in code:
  1. Maximum **1 sponsored result per 10 organic results** (`app_config.sponsored_per_page`).
  2. Always visually distinct + labelled "Sponsored" — no colour trickery.
  3. Sponsored venues still show their true Perch Score and live status. No rating
     inflation, no review suppression.
  4. Sponsored never appears in `/saved` or in "open now + seats free" filtered
     results if it isn't actually open / doesn't have seats.
  5. Admin can pause all ads instantly (one config flag) — the "kill switch".
- We do not sell search-ranking position for organic results, and we never sell
  review placement. This is stated in the operator onboarding copy.

### 7.8 Ranking (organic)

```
quality      = bayesian(avg_rating, review_count, prior=4.0, weight=5) / 5
proximity    = 1 - min(distance_m / 5000, 1)
liveness     = {seats_free:1.0, filling_up:0.6, no_seats:0.15, unknown:0.45} * recency
openness     = open_now ? 1 : 0.35
completeness = filled_fields / total_fields        # rewards good listings
score        = 0.40*quality + 0.30*proximity + 0.15*liveness + 0.10*openness + 0.05*completeness
```
`liveness` recency multiplier = `1 - age_min/90` (clamped 0.2–1). Sort modes:
**Best** (score), **Nearest** (distance), **Free seats first** (liveness then distance),
**Top rated** (rating then count). Sponsored injection happens *after* organic sort,
at most one, after the first 2 organic results.

A venue that is **closed now** is multiplied by `0.55` before sorting: a shut venue
cannot answer "should I walk there?", so it must never outrank an equivalent open one
(the 0.10 openness weight alone is too small to guarantee that). Closed venues still
appear — they are just demoted, and the card says `CLOSED` rather than showing a live
seat state.

## 8. Non-functional requirements

| Area | Target |
|---|---|
| Performance | LCP < 2.0 s on Moto G4 / Fast 3G for `/`; initial JS < 180 KB gz; map bundle lazy-loaded; API p95 < 120 ms in-region |
| Offline | App shell + last search + `/saved` render offline; check-ins and reviews queue and sync; UI always states staleness |
| Accessibility | WCAG 2.2 AA: contrast ≥ 4.5:1, targets ≥ 44 px, full keyboard path for consoles, visible focus, status not conveyed by colour alone, `prefers-reduced-motion` respected |
| Privacy | Location used only for the active query, never stored on the user profile without opt-in; coarse location only in analytics (rounded to ~1 km) |
| Security | All writes validated server-side; RBAC enforced in the Worker, not the router; sessions HttpOnly `__Host-` cookies; audit log for privileged actions |
| Reliability | Venue search degrades to list view if tiles/map fail; DB errors return typed envelopes, never HTML |
| Compatibility | Evergreen Chrome/Safari/Firefox; iOS 16+ (Background Sync is unsupported on Safari → fall back to sync-on-next-open) |
| Content | Every venue passes admin review before publication; no scraped Google reviews (licensing + accuracy) |

## 9. Metrics

**North star:** *Successful sits* — check-ins with `state='seats_free'` per week. It is
the only number that proves the product did its job.

| Metric | Definition | Hackathon target (demo) |
|---|---|---|
| Venue coverage | Published venues within 15 min walk of the demo location | ≥ 10 |
| Live-signal coverage | % of published venues with a check-in in last 24 h | ≥ 40% (seeded) |
| Activation | New user → first check-in within 24 h | 60% in usability test |
| Review velocity | Reviews per published venue per week | ≥ 0.5 |
| Operator supply | % venues claimed by an operator | ≥ 30% (seeded) |
| Ad integrity | Sponsored impressions ÷ organic impressions | < 15% |
| Trust | % reviews reported | < 3% |

## 10. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Cold start** — no venues, no check-ins | Fatal | Seed 10 real Bloomsbury venues by hand (in `db/seed.sql`); "be the first to report" empty state; founder-seeded check-ins clearly marked `source='seed'` and excluded from confidence counts |
| **Stale data** misleads a user | Trust loss | 90-min decay, age always visible, "confirm or correct" one-tap nudge on detail open |
| **Venue gaming** (fake check-ins/reviews) | Trust loss | Rate limits, one review per user, self-review block, admin visibility of report counts, sponsored labels |
| **Operators afraid of laptop campers** | Supply loss | `time_limit_minutes`, `buy_in_required`, `welcome` axis, and offer scheduling — gives operators control rather than exclusion |
| **Wrong accessibility claims** | Real-world harm | Label as venue-declared, "report inaccurate" on every fact row, admin correction, no "guaranteed" language |
| **Defamation / abusive reviews** | Legal | Moderation queue, reason-required hides, audit log, takedown contact, no anonymous reviews |
| **Offline write loss** | Frustration | IndexedDB queue + visible "3 pending updates" indicator + idempotency keys |
| **Scope creep** in 30 h | No demo | MoSCoW frozen at hour 2; cut list in `04-build-plan.md` |
| **Map tiles blocked/rate-limited** | Blank screen | List view is the source of truth; map is an enhancement; OSM tile usage policy respected |

## 11. Legal, privacy & ethics (UK context)

- **UK GDPR / DPA 2018.** Accounts = email + display name (legitimate interest /
  contract). Precise geolocation is processed transiently for the query and discarded;
  analytics stores ~1 km-rounded area only. Reviews are personal data → erasure
  anonymises the author (`user_id` nulled, display name "Former user") while keeping
  the text for venue integrity.
- **Minimum age 16.** Stated at signup; no age verification (documented limitation).
- **Reviews** are the author's opinion; we display them unedited and provide an
  operator reply path. Takedown only for policy breaches, logged.
- **Venue accuracy disclaimer**, shown on every detail page footer: *"Desk facts are
  reported by venues and visitors, not surveyed by Perch. Check before you travel."*
- **Accessibility claims** are declarations, not audits — never marketing "guaranteed
  step-free".
- **Photos** require an upload rights warranty + admin moderation; strip EXIF GPS on
  ingest.
- **No scraping** of Google Places reviews (ToS + database rights). Venue *names and
  addresses* may be cross-checked against open data (OSM, OGL-licensed) — attribute
  OSM where used.
- **Sponsored content** is always labelled; we keep a written ad policy and honour the
  cap in code, not just in prose. Public-sector venues get a note that paid promotion
  may need their comms approval.

## 12. Success definition for the weekend

Ship a demo where a judge can, on their own phone:
1. Open the PWA, allow location, see real nearby venues with live seat status.
2. Filter to "quiet + power + free", open a venue, understand in 5 seconds whether to go.
3. Check in, leave a review with axis ratings.
4. Switch to an operator account, change a house rule, publish an offer, reply to a review.
5. Switch to admin, approve a pending venue, hide a reported review, flip the ad kill switch.
6. Turn on airplane mode and still see saved venues with a "last updated" banner.
