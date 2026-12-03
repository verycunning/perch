# 04 · Build Plan — 30 hours, 4 people

**Team assumption:** 4 people, mixed front/back strength, one person designated
"demo owner" (drives the rehearsal, owns the seed data and the story).

**The one rule:** the *demo spine* works end-to-end by hour 9 — search → venue →
check-in → see the status change. Everything else is decoration on that spine.

---

## 1. Hour-by-hour

| Block | Wall clock | Track A — Platform/API | Track B — Consumer PWA | Track C — Operator console | Track D — Admin + UI kit | Gate |
|---|---|---|---|---|---|---|
| **0 · Align** | 0–1 | Read `01` §7, `03` §2–3. Argue once. Write decisions in `DECISIONS.md`. | Same. Sketch the 4 screens on paper. | Same. List the 6 operator fields that matter. | Same. Pick tokens, set up repo/branch protection. | Everyone can state the north-star metric |
| **1 · Contract freeze** | 1–3 | `schema.sql` → `db/migrations/0001_init.sql`; `wrangler.jsonc`; D1 local; `npm run db:reset`. Emit `src/shared/types.ts` + zod schemas. | Scaffold Vite + Tailwind + tokens + router + tab bar shell. Build `VenueCard` against **mock JSON**. | Scaffold `/ops` shell + sidebar. Build venue editor form against mock. | Admin shell + `Table`, `StatusBadge`, `Sheet`, `Toast`, `Chip` primitives. | **Schema + API paths frozen.** No changes without a migration + sign-off |
| **2 · Demo spine** | 3–9 | Auth (signup/login/session), `GET /venues` (bbox+rank), `GET /venues/:slug`, `POST /checkins`, `PUT /reviews`. Seed 11 venues. | Find list + filters + URL state, detail page with live pill, check-in sheet with optimistic UI. | Venue editor wired to real API (`PATCH`), photo upload optional. | `/admin/queue` reading `v_moderation_queue`; approve/hide actions. | **Gate 1 (H9):** a phone on the venue wifi can search → open → check in → pill changes |
| *Sleep* | 9–12 | 3 h block, staggered so someone is always awake | | | | |
| **3 · Role surfaces** | 12–17 | Reviews list/upsert + rate limits, saved venues, reports, operator endpoints, audit log, analytics events. | Saved tab, review composer (segmented ratings), `/me`, report flow, auth screens. | Dashboard stats, offers manager (incl. sponsored request), reviews inbox + reply. | Venue/review/offer transitions, users table, config screen, audit view. | **Gate 2 (H17):** all three roles demoable without touching a database GUI |
| **4 · Make it PWA** | 17–21 | Media/uploads, image sizes, `Cache-Control`, `/health`, error envelope consistency, idempotency on check-ins. | `vite-plugin-pwa`, manifest + icons, Workbox strategies, IndexedDB queue, offline banner, install prompt (incl. iOS hint). | Empty states, validation copy, completeness nudges, mobile polish. | `/admin/metrics` with 4 real queries; kill-switch test. | **Gate 3 (H21):** airplane mode → saved list renders + queued check-in syncs |
| **5 · Polish & freeze** | 21–25 | Rate-limit tuning, 12 integration tests, perf pass on search, `wrangler deploy`. | a11y pass (focus, labels, contrast, 44 px), skeletons, error boundaries, 200% zoom. | Copy pass from the deck (§8 of `02`). | Seed realism, screenshot assets, auditor role dry-run. | **Code freeze at H25.** Only fixes after this |
| *Sleep* | 25–28 | | | | | |
| **6 · Demo** | 28–30 | Deploy freeze, backup video, `db:reset && db:seed` rehearsal ×3. | Rehearse the 6-step consumer path on a real phone, on the venue's wifi and on 4G. | Rehearse operator beats. | Rehearse admin beats + kill switch. | **Every beat timed; nothing live-typed** |

**Sleep is a feature.** Two 3-hour blocks, staggered. A bug written at hour 23 by
someone who hasn't slept costs two hours at hour 28.

## 2. Parallelisation without blocking

The three UI tracks all depend on the API, which lands at H9. They must not wait:

1. At H3, Track A publishes `src/shared/types.ts` + `src/shared/schemas.ts` and a
   `mocks/fixtures.ts` with 4 venues shaped exactly like the real response.
2. UI tracks build against the fixtures behind a single `api.ts` seam
   (`USE_MOCKS` flag). Swapping to the live API is one file change.
3. Integration at H9 is then a merge, not a rewrite.

**File ownership (avoid merge conflicts):** `src/server/**` → A · `src/client/features/{find,map,venue,checkin,review,saved,me,auth}` → B · `src/client/features/ops/**` → C · `src/client/features/admin/**` + `src/client/components/**` + `src/client/styles/**` → D. Nobody edits another track's folder without a message in the channel.

## 3. Bootstrap (first 30 minutes, copy-paste)

```bash
# 1. app
npm create vite@latest . -- --template react-ts
npm i hono zod react-router @tanstack/react-query react-hook-form @hookform/resolvers
npm i -D wrangler vite-plugin-pwa workbox-window tailwindcss @tailwindcss/vite vitest
npm i leaflet react-leaflet && npm i -D @types/leaflet

# 2. cloudflare
npx wrangler login
npx wrangler d1 create perch            # paste database_id into wrangler.jsonc
npx wrangler r2 bucket create perch-media
npx wrangler kv namespace create RATE

# 3. database
cp db/schema.sql db/migrations/0001_init.sql
npx wrangler d1 migrations apply perch --local
npx wrangler d1 execute perch --local --file=db/seed.sql

# 4. verify the seed (should return 11 venues; 4 with a perch_score)
npx wrangler d1 execute perch --local --command \
  "SELECT status, COUNT(*) FROM venues GROUP BY status;"
npx wrangler d1 execute perch --local --command \
  "SELECT venue_id, review_count, perch_score FROM v_venue_stats WHERE review_count > 0;"
```

Add to `package.json`:

```json
"scripts": {
  "dev": "vite",
  "worker": "wrangler dev",
  "db:reset": "rm -rf .wrangler/state/v3/d1 && wrangler d1 migrations apply perch --local && wrangler d1 execute perch --local --file=db/seed.sql",
  "db:seed": "wrangler d1 execute perch --local --file=db/seed.sql",
  "test": "vitest run",
  "build": "tsc -b && vite build",
  "deploy": "npm run build && wrangler deploy"
}
```

**Demo reset must be one command.** `npm run db:reset` should take < 10 s.

## 4. Cut list (apply top-down, in order)

The MoSCoW in `01` §6 is the contract. If a gate slips, cut from here — never from the spine.

| Priority | Cut | Cost saved | Impact on demo |
|---|---|---|---|
| 1 | Dark mode | 1 h | None (tokens are already there) |
| 2 | Photo upload / gallery | 2 h | Use one static hero image per category |
| 3 | Operator analytics charts | 2 h | Show the 4 numbers as stat cards instead |
| 4 | Map view | 4 h | List-only demo still proves the thesis; keep "nearest" sort |
| 5 | CSV export, email digest | 1 h | None |
| 6 | Popular-times heatmap | 3 h | Say "next step" in the pitch |
| 7 | Admin metrics screen | 2 h | Quote numbers from the DB in the pitch |
| **never** | Offline saved list | – | It's the memorable PWA moment |
| **never** | Sponsored labelling / cap | – | It's the ethics answer judges will probe |
| **never** | Admin queue approve/hide | – | It's the third interface the brief asks for |

## 5. Demo script (3:00, one phone + one laptop)

**Setup before going on stage:** `npm run db:reset && npm run demo:live` — the reset
rebuilds the dataset and `demo:live` re-warms seat reports so nothing says "No reports" —
then: venue detail for *Bloomsbury
Coffee House* pre-opened in a second tab as `tom`; admin queue open in a third tab as
`sam`; phone on 4G (not venue wifi — you want to show it's a real network).

| Time | Beat | Exactly what you do | Line |
|---|---|---|---|
| 0:00 | Hook | — | "It's 11am, you need a desk for three hours, and you have no idea if the café near you has a free table. There are 40 free desks within a kilometre of this stage. **Nobody can find them.**" |
| 0:12 | Find | Phone: open the installed PWA, allow location | "This is Perch. Live seat reports from people working there right now." |
| 0:22 | Filter | Tap **Quiet ≥4**, **Power ≥3**, **Free seats** | "24 places → 6. Filtered on the things that actually matter, not on 'has wifi' buried in a review." |
| 0:35 | Decide | Open *British Library Café* | "**Seats free, reported 8 minutes ago, by 3 people.** Perch Score 84. Sockets along the mezzanine. Free — no purchase needed. That's the whole decision, in one screen." |
| 0:50 | Contribute | Tap **I'm here**, pick *Filling up*, submit | "One tap. And notice it's honest — one report decays in 90 minutes, so you can't trust a stale green dot." |
| 1:05 | Review | Back to detail → **Review** → segmented ratings + text | "Four ratings on the same scale the venue uses, so the score is comparable and the disagreement is visible." |
| 1:20 | Operator | Laptop, switch to `tom@perch.demo` | "Now the other side. Tom owns this café. He can't edit reviews — ever." |
| 1:30 | Operator controls | Edit house rules: *2 hour limit*, *buy-in required*, *laptops welcome* → save | "He controls the terms without having to police them at the counter." |
| 1:42 | Advertise | Publish offer "Filter coffee £1 after 2pm"; show the sponsored request | "Offers are free and organic. Paid placement is capped at one per ten results, always labelled, and never touches the rating." |
| 1:55 | Reply | Reviews inbox → reply to Maya's review | "Public reply, one per review, no deletion. That's the trust contract." |
| 2:05 | Admin | Laptop, `sam@perch.demo` → queue | "This is the part that makes it a marketplace rather than a wiki." |
| 2:12 | Moderate | Hide the reported 1-star review (reason required) → approve the pending venue | "Every privilege is logged. Nothing is deleted silently." |
| 2:25 | Kill switch | Toggle **ads_enabled** off, refresh consumer search | "One switch turns off all paid placement, platform-wide. We'd rather lose revenue than trust." |
| 2:35 | PWA | Phone: airplane mode on → **Saved** | "And it works on the Tube. Saved venues, cached, with an honest 'last updated' banner. The check-in I just made queues and syncs." |
| 2:45 | Close | — | "Free desks already exist. Perch is the confidence layer that makes them usable. **North star: successful sits.**" |

**Rules for the demo:** no live typing into long text fields (pre-fill and select), no
first-time logins on stage (sessions pre-warmed), no scrolling for more than 1 second
without a spoken reason, and a recorded 2-minute backup video in case the network dies.

## 6. Pitch outline (for the 5-minute variant)

1. **Problem (30 s)** — supply exists, certainty doesn't. Three unknowns: availability,
   welcome, workability. Name the failure of Google Maps precisely (population
   averages ≠ seats; prose reviews ≠ filters).
2. **Insight (15 s)** — "Waze for desks": operators declare the rules, the crowd
   reports the seats.
3. **Demo (2:00)** — as above, compressed to the spine.
4. **Evidence (30 s)** — 11 real venues seeded, 14 reviews, 3 roles, offline-capable,
   PWA installable, sub-2s LCP. Show the four numbers from `/admin/metrics`.
5. **Business (30 s)** — free for users; operators pay for verified badge + sponsored
   slots (capped, labelled); affiliate on the "suggest a venue" flow. Unit economics in
   one line: "one claimed venue ≈ £X/month; 400 venues in one city ≈ £Y ARR."
6. **Why us / why now (15 s)** — hybrid work is permanent, high streets need footfall,
   and public buildings are an under-used public asset.
7. **Ask (15 s)** — next: OSM import for coverage, operator outreach in one borough,
   sensor partnerships. "We need a pilot with one council."

## 7. Judge Q&A prep

| Question | Answer (short) |
|---|---|
| "Isn't this Google Maps?" | "Maps answers *does it exist*. We answer *is there a seat now, and will I be welcome for two hours*. Google's busyness is a population average over a whole venue; ours is a timestamped, decaying, one-tap report. And our four desk facts are filterable — reviews aren't." |
| "How do you stop fake reviews and fake check-ins?" | "One review per account per venue (edit, not duplicate), venue members can't review their own venue, three reports auto-hides pending human review, operator and seed check-ins are labelled as such, and every moderation action is audit-logged. It's heuristic, not perfect — we say so." |
| "Cold start?" | "The harder side is supply, so we start with operators: a claimed listing is free marketing for them. Demand-side we seed one walkable area densely (a 15-minute radius) rather than a whole city thinly — density is what makes the live signal work." |
| "Who pays?" | "Operators: verified badge, and capped sponsored placement. Never ranking for organic results, never rating changes. Public-sector venues may need comms approval, which is why claims go through human review." |
| "Privacy?" | "Location is used per-query and not stored; analytics rounds to about a kilometre. Reviews are personal data, so erasure anonymises the author and keeps the text. UK GDPR basis is legitimate interest for discovery, contract for accounts." |
| "What's actually hard here?" | "Two things: the live-signal trust model (decay, confidence, gaming) and making a map app work offline. Those are the two areas where we spent disproportionate time." |
| "What would you do with another month?" | "OSM import for city-scale coverage, reviewer trust weighting, push notifications for 'a seat just freed up at a saved venue', and an operator API so libraries can sync hours automatically." |
| "Did AI write this?" | Be honest about what you generated vs. what you debugged. Judges respect "we used AI for boilerplate, and we can explain every line of the ranking and moderation logic". |

## 8. Manual QA checklist (run at H24, not at 2am)

**Functional**
- [ ] Guest: search, filter, open venue, open map, hit a write action → redirected to login → returns to the same screen after login.
- [ ] Check-in twice within 30 min → second is rate-limited with a useful message.
- [ ] Review: <20 chars blocked inline; submit; edit; score updates after the 3rd review.
- [ ] Operator cannot open `/admin/*` (403 page, not a blank screen) and cannot `PATCH` a venue they don't own (test with curl).
- [ ] Admin: approve a venue → it appears in public search immediately.
- [ ] Admin: hide a review → venue score recalculates.
- [ ] Ads: sponsored appears at most once; turning `ads_enabled` off removes it everywhere.
- [ ] Report flow: 3 reports on the same review → auto-hidden.

**PWA / offline**
- [ ] Install prompt appears on 2nd visit; installed app opens standalone with correct theme colour.
- [ ] Airplane mode: app shell loads, `/saved` renders, banner shows last-updated time.
- [ ] Offline check-in queues; on reconnect it syncs exactly once (check the DB row count).
- [ ] Hard refresh after a deploy shows "New version ready", not a white screen.

**Device / a11y**
- [ ] iPhone Safari + Android Chrome + desktop Firefox.
- [ ] 320 px width, 200% zoom, landscape.
- [ ] Keyboard-only: can you complete a check-in and a review? Is focus visible everywhere?
- [ ] Screen reader: the availability pill announces state + age + count.
- [ ] `prefers-reduced-motion` on → no sheet animation.
- [ ] Contrast check on the four status pills and the disabled button.

**Content**
- [ ] Every seeded venue reads like a human wrote it.
- [ ] No placeholder text, no "Lorem", no `undefined`, no `NaN`.
- [ ] The disclaimer appears on every venue detail page.
- [ ] Sponsored label is visible on both card and detail.

## 9. Risks specific to the weekend

| Risk | Mitigation (do this, not "be careful") |
|---|---|
| Conference wifi dies mid-build | `npm ci` and vendor `node_modules` before arrival; work local-only; `wrangler dev --local` needs no network |
| Cloudflare account/billing not ready | Create the D1/R2/KV resources during the pre-hack checklist, not at hour 1 |
| Two people edit the same file | Folder ownership (§2) + one branch per track + merge to `main` at each gate |
| Scope creep at hour 18 ("what if we add booking?") | Read §4 out loud. The answer is in the table |
| Demo data goes stale | All seed timestamps are relative to `now`, so check-ins are always fresh; `db:reset` before each rehearsal |
| Judge asks to try it themselves | Have a QR code to the deployed URL + a "demo" account card. Guest browsing must work with zero login |
| One person becomes the bottleneck | Pair at each gate: the non-owner of a track drives the demo of that track. Bus factor 2 everywhere |

## 10. After the hackathon (if you keep going)

1. Replace hand-rolled auth with a managed IdP (passkeys) — removes the biggest
   liability in the current design.
2. OSM ingestion for city-scale venue coverage, with a human-in-the-loop claim flow.
3. Reviewer trust weighting + device-level dedupe for the rating pipeline.
4. Operator API + webhooks so venue management systems (libraries, chains) can push
   hours and closures.
5. Swap bbox+haversine for a geohash index or a dedicated geo store; move search to a
   read replica.
6. Formal accessibility partnership — replace "declared by venue" with audited data
   where it matters most.
