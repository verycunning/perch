# 03 · Technical Design

**Product:** Perch · **Target:** one Cloudflare Worker + one PWA · **Build budget:** 30 h

---

## 1. Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│  PWA  (React 19 + Vite + TS + Tailwind)                          │
│  /  /map  /venue/:slug  /saved  /me  |  /ops/*  |  /admin/*      │
│  Service Worker (Workbox)  ·  IndexedDB queue  ·  Leaflet (lazy) │
└───────────────────────────┬──────────────────────────────────────┘
                            │  HTTPS  /api/v1/*   (JSON, cookie auth)
┌───────────────────────────▼──────────────────────────────────────┐
│  Cloudflare Worker (Hono)                                        │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │ middleware: requestId → secureHeaders → cookieSession →     │  │
│  │             rateLimit → zodValidate → requireRole           │  │
│  ├────────────────────────────────────────────────────────────┤  │
│  │ routes: public · account · user · operator · admin · media  │  │
│  │ services: venueService · rankService · availabilityService  │  │
│  │           reviewService · offerService · moderationService  │  │
│  │           analyticsService                                  │  │
│  └────────────────────────────────────────────────────────────┘  │
│  bindings: DB (D1) · MEDIA (R2) · RATE (KV) · LIMITER (RL)       │
└──────┬──────────────────┬──────────────────┬─────────────────────┘
       │                  │                  │
   ┌───▼────┐        ┌────▼────┐        ┌────▼─────┐
   │  D1    │        │   R2    │        │ KV / RL  │
   │ SQLite │        │ photos  │        │ limits,  │
   │ 14 tbl │        │ + cache │        │ sessions │
   └────────┘        └─────────┘        └──────────┘
                            │
                    ┌───────▼────────┐
                    │ MapTiler raster│  (client-side, no server proxy;
                    │ tiles (OSM)    │   key referrer-restricted)
                    └────────────────┘
```

**One deployable.** Workers Static Assets serves the built SPA, the same Worker
serves `/api/v1`. No CORS, no second origin, same-site cookies just work.

### 1.1 Stack decisions

| Choice | Why | Rejected alternative |
|---|---|---|
| **Cloudflare Workers + Hono** | Edge latency in-region, cheap, D1/R2 bindings, single deploy | Node/Express on Fly (cold starts, more moving parts); Next.js (SSR we don't need, slower builds, PWA friction) |
| **D1 (SQLite)** | Relational integrity for moderation/relational joins, zero-ops, local `--local` dev | Supabase/Postgres (great, but we'd lose offline-first edge control + adds a service to configure); KV-only (no joins, no transactions for claims) |
| **React + Vite + TS** | Fastest hackathon velocity, huge ecosystem, `vite-plugin-pwa` is turnkey | SvelteKit (nice, smaller team familiarity); plain Web Components (slower) |
| **Tailwind v4** | Design tokens as CSS vars, no CSS architecture debate at 3am | CSS modules (more files, slower iteration) |
| **Leaflet + MapTiler raster tiles** | 42 KB, no vendor lock-in, marker clustering solved, free tier; served by a provider whose terms permit app use (`05`) | `tile.openstreetmap.org` directly (usage policy forbids app-scale use, no SLA); Mapbox GL (proprietary v2+ licence); MapLibre + PMTiles (best long-term, true offline, ~4 h — post-hackathon) |
| **Hand-rolled session auth** | 2 hours total, no vendor onboarding | Clerk/Auth0/Supabase Auth (2 h of integration + config; revisit post-hackathon) |
| **PBKDF2 via WebCrypto** | Native in Workers, no native deps | bcrypt/argon2 (WASM cost, CPU limits) |
| **Zod** | One schema → runtime validation + TS types | manual validation (drift) |
| **Vitest + Playwright** | Unit math + 1 smoke e2e | Full test pyramid (no time) |

### 1.2 Repository layout

```
.
├── README.md
├── docs/                        01–04 (this set)
├── db/
│   ├── schema.sql               single source of truth for the DB
│   ├── seed.sql                 demo venues / users / reviews / check-ins
│   └── migrations/              wrangler d1 migrations (0001_init.sql …)
├── wrangler.jsonc
├── package.json
├── vite.config.ts
├── public/                     icons (192/512/maskable), robots.txt, offline.html
├── src/
│   ├── client/                 ── PWA ──
│   │   ├── main.tsx  App.tsx  routes.tsx
│   │   ├── shell/              TabBar, Sidebar, AppHeader, OfflineBanner
│   │   ├── features/
│   │   │   ├── find/           FindPage, VenueCard, FilterSheet, useVenueSearch
│   │   │   ├── map/            MapPage, VenueMap, pins, clusters
│   │   │   ├── venue/          VenueDetail, FactsTable, HoursTable, ReviewList
│   │   │   ├── checkin/        CheckinSheet, useCheckin
│   │   │   ├── review/         ReviewForm, RatingGroup
│   │   │   ├── saved/  me/  auth/
│   │   │   ├── ops/            OpsShell, Dashboard, VenueEditor, Offers, ReviewsInbox
│   │   │   └── admin/          AdminShell, Queue, VenuesTable, UsersTable, Config
│   │   ├── components/         ui primitives (Button, Sheet, Chip, Toast, Table…)
│   │   ├── lib/                api client, sw registration, idb queue, geolocation
│   │   └── styles/tokens.css
│   ├── server/                 ── Worker ──
│   │   ├── index.ts            app entry, mount, static assets fallback
│   │   ├── middleware/         session, role, ratelimit, error, validate
│   │   ├── routes/             auth, venues, checkins, reviews, offers,
│   │   │                       operator, admin, media, meta
│   │   ├── services/           rank, availability, score, moderation, analytics
│   │   ├── sql/                prepared query constants
│   │   └── lib/                crypto, ids, geo, http, audit
│   └── shared/                 types.ts, constants.ts, zod schemas (client+server)
└── tests/                      unit/ (geo, score, rank), e2e/ (smoke)
```

## 2. Data model

`db/schema.sql` is authoritative. ERD:

```
users ─┬─< sessions
       ├─< venue_members >─ venues
       ├─< reviews        >─ venues       (1 per user per venue)
       ├─< availability_reports >─ venues (check-ins)
       ├─< saved_venues   >─ venues
       └─< content_reports
venues ─┬─< venue_photos          (R2 keys)
        ├─< offers                (offers + sponsored)
        └─< analytics_events      (views, clicks, directions)
app_config (key/value)   audit_log (actor, action, target, meta)
```

Design notes:

- **IDs**: UUIDv4 (`crypto.randomUUID()`). Slugs are separate and stable for URLs.
- **Timestamps**: UTC, stored in SQLite's canonical `YYYY-MM-DD HH:MM:SS.SSS` form
  (space separator, no trailing `Z`). **Not** `…T…Z`: `'T' > ' '` in ASCII, so an
  ISO string sorts incorrectly against `datetime('now')` in SQL comparison — a bug
  that costs an afternoon if you find it late. The API serialises to ISO-8601 with
  a `Z` on the way out; the client renders in `Europe/London`. Never store local times.
- **Booleans**: `INTEGER 0/1` with CHECK (SQLite has no bool).
- **Desk facts**: `wifi/power/quiet/welcome` are `INTEGER CHECK BETWEEN 1 AND 5`,
  identical semantics for operator claims and reviews — the single taxonomy from
  the product spec.
- **Opening hours**: JSON per weekday (`{"mon":[["08:00","18:00"]], …}`) because a
  normalised table costs a day of CRUD work for zero demo value. Documented
  migration path: `opening_hours(id, venue_id, weekday, opens, closes)`.
- **Denormalised counters** (`venues.review_count`, `rating_sum`) are *not* stored;
  they're computed in SQL with a CTE at read time. At our scale (< 10 k rows) this
  is faster to build and impossible to desync.
- **Soft delete** only where content integrity matters (reviews, users); venues use
  `status='archived'`.

### 2.1 Geo strategy

D1 has no PostGIS. Three-layer approach:

1. **Bounding box** in SQL (index-friendly) computed from centre + radius.
2. **Haversine** ordering/tie-break in SQL for the candidate set (≤ ~200 rows).
3. **Geohash** (`geohash` column, 7 chars ≈ 153 m) written on insert/update — used
   for map-viewport queries and cache keys (`/api/v1/venues?gh=5cnuh5`).

```sql
-- candidate set for "within 1.5 km of Bloomsbury"
SELECT v.*, (
  6371000 * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(v.lat - :lat)/2), 2) +
    COS(RADIANS(:lat)) * COS(RADIANS(v.lat)) *
    POWER(SIN(RADIANS(v.lng - :lng)/2), 2)
  ))
) AS distance_m
FROM venues v
WHERE v.status = 'published'
  AND v.lat BETWEEN :minLat AND :maxLat
  AND v.lng BETWEEN :minLng AND :maxLng
ORDER BY distance_m
LIMIT 200;
```
`idx_venues_geo(status, lat, lng)` makes the bbox a range scan. If we ever outgrow
this: geohash prefix + `LIKE '5cnuh%'`, or move the read path to Vectorize/D1 read
replicas. Explicitly out of scope.

### 2.2 Live availability query

```sql
WITH live AS (
  SELECT venue_id, state, source, created_at,
         ROW_NUMBER() OVER (PARTITION BY venue_id ORDER BY created_at DESC) rn,
         COUNT(*)      OVER (PARTITION BY venue_id) report_count,
         SUM(CASE WHEN created_at > datetime('now','-30 minutes') THEN 1 ELSE 0 END)
           OVER (PARTITION BY venue_id) count_30
  FROM availability_reports
  WHERE created_at > datetime('now','-90 minutes')
)
SELECT venue_id, state, source, created_at, report_count, count_30,
       (strftime('%s','now') - strftime('%s', created_at)) / 60 AS age_min
FROM live WHERE rn = 1;
```
Window functions are used deliberately so the "latest + count + recency" triple is
one pass — this query runs inside the search CTE.

### 2.3 Ranking SQL (organic)

```sql
WITH stats AS (
  SELECT venue_id,
         COUNT(*) AS n,
         AVG(rating) AS avg_rating,
         AVG(wifi) AS wifi_m, AVG(power) AS power_m,
         AVG(quiet) AS quiet_m, AVG(welcome) AS welcome_m
  FROM reviews WHERE status = 'published' GROUP BY venue_id
),
ranked AS (
  SELECT v.id, v.slug, v.name, d.distance_m, s.n, s.avg_rating,
         ROUND(20.0 * (
           COALESCE(s.wifi_m, :dw) + COALESCE(s.power_m, :dp) +
           COALESCE(s.quiet_m, :dq) + COALESCE(s.welcome_m, :dwe)
         ) / 4.0) AS perch_score,
         (  0.40 * ((COALESCE(s.avg_rating, 4.0) * COALESCE(s.n,0) + 20.0)
                    / (COALESCE(s.n,0) + 5.0) / 5.0)
          + 0.30 * (1 - MIN(d.distance_m / 5000.0, 1))
          + 0.15 * (CASE l.state WHEN 'seats_free' THEN 1.0
                                 WHEN 'filling_up' THEN 0.6
                                 WHEN 'no_seats'   THEN 0.15
                                 ELSE 0.45 END
                    * MAX(0.2, 1 - COALESCE(l.age_min, 90) / 90.0))
          + 0.10 * CASE WHEN :open_now_ok THEN 1.0 ELSE 0.35 END
          + 0.05 * (v.completeness / 1.0)
         ) AS score
  FROM venues v
  JOIN candidates d ON d.id = v.id
  LEFT JOIN stats s ON s.venue_id = v.id
  LEFT JOIN live  l ON l.venue_id = v.id
  WHERE v.status = 'published' AND (:category IS NULL OR v.category = :category)
)
SELECT * FROM ranked ORDER BY score DESC LIMIT :limit OFFSET :offset;
```
Bayesian prior = 4.0 with weight 5 so a brand-new venue with one 5★ doesn't outrank
a 4.6★ venue with 40 reviews. Sponsored injection happens in the service layer after
ordering (see §5.4).

## 3. API contract

Base: `/api/v1`. JSON only. Cookie session auth. All errors use one envelope:

```json
{ "error": { "code": "RATE_LIMITED", "message": "You reported this place recently.",
             "fields": { "venue_id": "Update allowed after 18 minutes." } } }
```

Codes: `UNAUTHENTICATED 401`, `FORBIDDEN 403`, `NOT_FOUND 404`, `VALIDATION_FAILED 422`,
`CONFLICT 409`, `RATE_LIMITED 429`, `INTERNAL 500`. `fields` is present only for
validation errors so the client can map them onto inputs.

### 3.1 Auth

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| POST | `/auth/signup` | – | `{email, password, display_name}` → `{user}` + Set-Cookie |
| POST | `/auth/login` | – | `{email, password}` → `{user}` + Set-Cookie |
| POST | `/auth/logout` | user | – → `204` (deletes session) |
| GET | `/auth/me` | – | → `{user \| null, roles: string[]}` |

### 3.2 Discovery (public)

| Method | Path | Notes |
|---|---|---|
| GET | `/venues` | `?lat&lng&radius=1500&q&category&wifi=4&power=3&quiet=4&welcome&buy_in=false&step_free=true&open_now=1&live=1&sort=best\|nearest\|live\|rating&page=1&limit=12` → `{items, total, page, sponsored_slot, center, radius}` |
| GET | `/venues/:slug` | Full venue + live + score + offers + 3 reviews → `{venue, live, score, offers, reviews_preview}` |
| GET | `/venues/:slug/availability` | `{state, age_min, report_count, confidence, source}` (cheap, polled) |
| GET | `/venues/:slug/reviews` | `?sort=newest\|helpful&page` → `{items, total, breakdown}` |
| GET | `/venues/:slug/hours` | → `{open_now, today, week, timezone}` |
| GET | `/meta/facets` | categories, axis definitions, filter ranges → cached 1 h |
| GET | `/health` | `{ok, db, version}` |

### 3.3 User actions (auth required)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/venues/:id/checkins` | `{state, note?, idempotency_key}` | 1 per venue / 30 min / user → `{live}` |
| PUT | `/venues/:id/reviews` | `{rating, wifi, power, quiet, welcome, body, visited_on?, spend_gbp?}` | Upsert (one per user) → `{review, score}` |
| PATCH | `/reviews/:id` | partial | author only |
| DELETE | `/reviews/:id` | – | author or admin |
| PUT | `/venues/:id/saved` | – | idempotent → `{saved:true}` |
| DELETE | `/venues/:id/saved` | – | → `{saved:false}` |
| GET | `/me/saved` | – | `?include_live=1` |
| GET | `/me/reviews` | – | author's reviews + status |
| PATCH | `/me` | `{display_name?, home_location?}` | |
| POST | `/reports` | `{subject_type, subject_id, reason, detail?}` | dedupes per reporter+subject |
| POST | `/events` | `{type, venue_id, meta}` | batched analytics beacon (view, directions_click, offer_click) |

Example — check-in:

```http
POST /api/v1/venues/8f2c.../checkins
Content-Type: application/json
Cookie: __Host-perch=…

{ "state": "seats_free", "note": "back corner by windows", "idempotency_key": "b41f…" }

HTTP/1.1 201 Created
{
  "live": { "state": "seats_free", "age_min": 0, "report_count": 3,
            "confidence": "high", "source": "user" },
  "next_allowed_at": "2026-12-03T19:30:00.000Z"
}
```

### 3.4 Operator (role `operator` + `venue_members` row)

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/operator/venues` | – | venues the caller owns/manages + live + stats |
| POST | `/operator/venues` | venue draft or `{claim_venue_id, evidence}` | → `pending` or `operator_pending` claim |
| PATCH | `/operator/venues/:id` | partial venue | membership-checked; audit-logged |
| POST | `/operator/venues/:id/photos` | multipart | → R2 key, `status='pending'` |
| DELETE | `/operator/venues/:id/photos/:photoId` | – | |
| GET | `/operator/offers` | `?venue_id` | |
| POST | `/operator/offers` | `{venue_id, kind:'offer'\|'sponsored', title, body, cta_url, starts_at, ends_at}` | `sponsored` → `pending_review` |
| PATCH | `/operator/offers/:id` | partial | cannot self-activate sponsored |
| POST | `/operator/reviews/:id/reply` | `{body}` | one reply, editable |
| GET | `/operator/reviews` | – | reviews across the venues you manage, with reply state |
| GET | `/operator/analytics` | `?venue_id&range=7d\|30d` | `{views, checkins, saves, directions, offer_ctr, series[]}` |

### 3.5 Admin (role `admin`)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/queue` | `?type=venue\|claim\|review\|offer` unified, oldest-first |
| GET | `/admin/venues` / `/admin/reviews` / `/admin/offers` / `/admin/users` | `?status&q&page` |
| POST | `/admin/venues/:id/transition` | `{action: approve\|reject\|suspend\|reinstate\|archive, reason?}` |
| POST | `/admin/venues/:id/verify` | `{verified, note?}` |
| PATCH | `/admin/venues/:id` | full edit, audit-logged |
| POST | `/admin/reviews/:id/transition` | `{action: hide\|restore\|delete, reason}` |
| POST | `/admin/offers/:id/transition` | `{action: approve\|reject\|pause\|resume, reason?}` |
| POST | `/admin/claims/:id/transition` | `{action: approve\|reject, reason?}` → inserts `venue_members` |
| GET | `/admin/users` · PATCH `/admin/users/:id` | `{role?, status?}` |
| GET | `/admin/metrics` | `?range=24h\|7d` |
| GET | `/admin/audit` | `?actor&action&subject_type&from&to` |
| GET/PUT | `/admin/config` | typed key/value; PUT requires `admin` |

### 3.6 RBAC matrix (enforced in middleware, not the router)

| Capability | guest | user | operator (own venue) | admin |
|---|---|---|---|---|
| Read published venues/reviews | ✅ | ✅ | ✅ | ✅ |
| Check in / review / save / report | – | ✅ | ✅ | ✅ |
| Read unpublished venue | – | – | own only | ✅ |
| Edit venue facts | – | – | own only | ✅ |
| Create offer | – | – | own only | ✅ |
| Create **sponsored** offer (live) | – | – | request only | ✅ approve |
| Reply to review | – | – | own venue | ✅ (as admin note) |
| Hide/delete review | – | own only | – | ✅ |
| Role management, config, audit | – | – | – | ✅ |

## 4. Auth & sessions

- **Signup**: email (lowercased, unique), password ≥ 10 chars (no composition rules —
  length wins), `display_name` 2–40.
- **Hashing**: `PBKDF2-HMAC-SHA256`, 210 000 iterations, 16-byte random salt, stored as
  `pbkdf2$210000$<salt_b64>$<hash_b64>`. Verify with constant-time compare.
  (Workers CPU limit: ~40 ms per hash — acceptable; documented upgrade path to
  Argon2id-WASM or a managed IdP.)
- **Session**: 32 random bytes, `base64url`. Only `SHA-256(token)` is stored in
  `sessions.id` — a DB leak doesn't grant logins. Cookie:
  `__Host-perch=<token>; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`.
- **CSRF**: `SameSite=Lax` blocks cross-site POSTs; additionally every mutating request
  must have `Origin` (or `Referer`) matching the deployment host, else `403 CSRF`.
  No token endpoint needed.
- **Rotation**: new session token on login; `DELETE FROM sessions WHERE user_id=?` on
  "sign out everywhere"; expired sessions purged lazily on `auth/me`.
- **Rate limits** (per IP + per user, KV or native Rate Limiting binding):

| Endpoint | Limit |
|---|---|
| `POST /auth/login`, `/auth/signup` | 10 / 10 min / IP |
| `POST /venues/:id/checkins` | 1 / 30 min / venue / user |
| `PUT /venues/:id/reviews` | 1 / venue / user (upsert), 20 / day / user |
| `POST /reports` | 20 / day / user |
| `POST /operator/venues/:id/photos` | 10 / hour / venue |
| All `/api/v1` | 300 / min / IP burst, 60 / min / user |

## 5. Server-side behaviour

### 5.1 Validation
Every handler validates with a shared Zod schema from `src/shared/schemas.ts`. The
same schema drives client form validation, so error messages can't drift. Bodies
limited to 32 KB (JSON) / 5 MB (multipart).

### 5.2 Perch Score
Computed in SQL alongside reviews (`AVG` of the four axis means × 20). Returned as
`null` when `n < 3`; the client renders "New". Never computed from operator claims.

### 5.3 Availability derivation
`availabilityService.derive(rows)` implements spec §7.3 exactly: 90-min window, latest
state, `count_30`, confidence rules, `age_min`. Unit-tested with fixed clock
(no `Date.now()` inside; time is injected).

### 5.4 Sponsored injection
```
organic = rank(query)                       # never touched by money
cap     = config.sponsored_per_page (default 1)
if config.ads_enabled and organic.length >= 3 and eligibleSponsoredSlotExists:
    insert at index 2 (after first 2 organic results), labelled {sponsored:true}
```
Eligibility also requires: offer `status='active'`, venue `published`, venue respects
the *active* hard filters (open_now / live / buy_in), and the venue isn't already in
the organic page. This is the "no pay-to-win on facts" rule from the spec.

### 5.5 Audit
`auditLog(actor, action, subject_type, subject_id, before, after)` inserts one row for
every admin mutation and every operator edit of a published venue. Fire-and-forget via
`ctx.waitUntil` — a logging failure must never fail the user's request.

### 5.6 Media
`POST /operator/venues/:id/photos` → validate magic bytes (not just MIME), ≤ 5 MB,
reject GIF/SVG, strip EXIF (re-encode via `ImageTransform`/`cf.image` or accept as-is
with EXIF scrubbed by removing APP1), store in R2 at `venues/{id}/{uuid}.jpg`. Served
by `GET /media/*` with `Cache-Control: public, max-age=31536000, immutable` and
`Content-Disposition: inline`. Photos are `pending` until admin approval; the venue
keeps its previous photo meanwhile.

## 6. PWA & offline

### 6.1 Manifest

```json
{
  "name": "Perch — find a free desk",
  "short_name": "Perch",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#F8FAFC",
  "theme_color": "#4338CA",
  "categories": ["productivity", "travel", "utilities"],
  "icons": [
    { "src": "/icons/192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png",
      "purpose": "maskable" }
  ],
  "shortcuts": [
    { "name": "Near me", "url": "/?near=1" },
    { "name": "Saved",   "url": "/saved" }
  ]
}
```

### 6.2 Caching strategy (Workbox)

| Resource | Strategy | Notes |
|---|---|---|
| App shell (`index.html`, JS, CSS, fonts) | Precache + `StaleWhileRevalidate` | Versioned by build hash; `cleanupOutdatedCaches` |
| `GET /api/v1/venues?...` (search) | `NetworkFirst`, 3.5 s timeout → cache 24 h | Cache key normalised (sorted query params) so filter permutations don't explode |
| `GET /api/v1/venues/:slug` | `StaleWhileRevalidate`, 7 d | Detail must open offline |
| `GET /venues/:slug/availability` | `NetworkOnly` + 30 s in-memory | Never show a cached live state as if live |
| `GET /api/v1/me/saved` | `NetworkFirst` → cache | The offline "saved" list |
| Images `/media/*`, venue photos | `CacheFirst`, 30 d, max 200 entries | `ExpirationPlugin` |
| Basemap tiles (MapTiler) | `CacheFirst`, 7 d, max 500 entries, cache `map-tiles-v1` | Best-effort + "save this area" precache of a 1.5 km radius on map open (`05` §6); map degrades to banner |
| `POST /checkins`, `PUT /reviews`, `/reports`, `/events` | `NetworkOnly` + `BackgroundSyncPlugin` | Queue in IndexedDB, replay on reconnect |

**Offline UX contract**
- Any screen served from cache shows `OfflineBanner`: *"Offline — last updated {time}"*.
- Live availability is **never** served from cache; offline it renders "No live data
  while offline".
- Queued writes appear in `/me` as `Pending updates (n)`; `POST`s carry
  `idempotency_key` (UUID per user action) so replays can't double-write — the server
  stores keys in `availability_reports.idempotency_key` with a unique index.
- iOS Safari has no Background Sync → register a `visibilitychange`/`online` flush in
  the app layer as the fallback path. This is a hard requirement, not a nice-to-have.

### 6.3 Update flow
`registerSW({ immediate: true })` with `onNeedRefresh` → toast **"New version ready"**
+ *Reload*. Never auto-reload mid-review-form (check `dirty` state first).

### 6.4 Install
Custom in-app banner after 2nd visit (`localStorage.visits >= 2`) using the captured
`beforeinstallprompt`; iOS shows a 1-step "Share → Add to Home Screen" hint instead.
Dismissed state persists 30 days.

## 7. Front-end architecture

- **Routing**: React Router 7 data router. Lazy routes: `/map` (Leaflet),
  `/ops/*`, `/admin/*` are separate chunks so the consumer shell stays < 180 KB gz.
- **Data**: `useSWR`-style hook over `fetch` with `AbortController` per query key;
  no Redux. Server is the source of truth; local state only for sheets/forms.
- **Search state in the URL** (`useSearchParams`) — back button and sharing work for
  free; the SW cache key derives from the same normalised params.
- **Optimistic writes**: check-in/save update a small `useOptimistic` store; rollback
  on error with a toast that preserves the user's input.
- **Forms**: `react-hook-form` + `zodResolver` with the shared schema.
- **Errors**: one `ErrorBoundary` per shell area + a route-level 404 ("That venue
  doesn't exist — it may have been removed"). Failed API calls render inline retry,
  never a blank screen.
- **Time**: all timestamps from the server are ISO UTC; a single `useNow(30_000)` tick
  drives relative labels ("8 min ago") so they age correctly without a refetch.

## 8. Security checklist

- [ ] RBAC in Worker middleware; every `/operator/*` handler re-checks
      `venue_members` for the specific venue id (never trust `venue_id` from the body).
- [ ] Zod on every body/query param; reject unknown keys (`.strict()`).
- [ ] Parameterised D1 statements only (`db.prepare(...).bind(...)`); no string SQL.
- [ ] `SecureHeaders` middleware: CSP (`default-src 'self'`, `img-src 'self' data:
      https://api.maptiler.com`, `connect-src 'self' https://api.maptiler.com`), HSTS, `nosniff`,
      `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`
      (`geolocation=(self)`).
- [ ] No secrets in the client bundle; `JWT`/session secret not needed (opaque tokens).
- [ ] Upload: magic-byte check, size cap, EXIF strip, no SVG, random R2 keys.
- [ ] Email/display name escaped on render (React default) + stripped of control chars
      on write.
- [ ] Login responses are constant-time-ish: always hash even when the user is missing.
- [ ] Audit log for every privileged mutation (append-only; no delete endpoint).
- [ ] Admin session re-auth ("confirm password") for role grants and config changes —
      P1, note it in the demo as a known gap if not implemented.

## 9. Performance budgets

| Metric | Budget | How |
|---|---|---|
| Initial JS (consumer) | < 180 KB gz | Route splitting, Leaflet lazy, no icon library (inline SVG) |
| LCP `/` | < 2.0 s on Fast 3G / mid-tier Android | Preconnect to tile host, skeleton cards, deferred SW registration |
| API p95 | < 120 ms | Single-round-trip search CTE, indexes, no N+1 (batch review previews) |
| Images | AVIF/WebP, 640×400 card, 1280 hero, `srcset`, `loading=lazy` | Cloudflare Image Resizing or build-time derivatives |
| Search payload | < 60 KB for 12 results | No full review bodies in list responses |

## 10. Observability

- `requestId` on every request (returned in `x-request-id`, logged on errors).
- Structured `console.log` JSON → Workers Logs; a `tail` script for local debugging.
- `analytics_events` table (not a third party): `view`, `directions_click`,
  `checkin`, `review_posted`, `offer_impression`, `offer_click`, `search`. Powers
  operator analytics and admin metrics; `meta` JSON has lat/lng rounded to 2dp (~1 km).
- `/api/health` checks D1 with `SELECT 1`.
- Demo-day safety: seed script is idempotent (`npm run db:reset && npm run db:seed`)
  so a broken demo can be restored in < 30 s.

## 11. Testing

| Layer | What | Tool |
|---|---|---|
| Unit | `haversine`, `geohashEncode`, `deriveAvailability` (confidence bands, decay), `perchScore`, rank weights, Zod schemas | Vitest |
| Integration | 12 API cases against a local D1 (auth → check-in → rate limit → review upsert → admin transition) | Vitest + `unstable_dev` / Miniflare |
| E2E smoke | Search → detail → check-in → review → operator reply → admin approve | Playwright (Chromium only) |
| Manual | Airplane-mode saved list, install prompt, iOS Safari sync fallback, keyboard-only console pass | checklist in `04-build-plan.md` |

## 12. Deployment

```jsonc
// wrangler.jsonc (shape)
{
  "name": "perch",
  "main": "src/server/index.ts",
  "compatibility_date": "2026-11-01",
  "assets": { "directory": "./dist/client", "binding": "ASSETS",
              "not_found_handling": "single-page-application" },
  "d1_databases": [{ "binding": "DB", "database_name": "perch",
                     "database_id": "…", "migrations_dir": "db/migrations" }],
  "r2_buckets": [{ "binding": "MEDIA", "bucket_name": "perch-media" }],
  "kv_namespaces": [{ "binding": "RATE", "id": "…" }],
  "observability": { "enabled": true },
  "vars": { "ENVIRONMENT": "production" }
}
```

- **Local**: `wrangler dev` + `--local` D1 (SQLite file), R2 simulated locally.
  Everything (including uploads) must work offline-of-cloud so we can build on bad
  conference wifi.
- **Environments**: `--env preview` for PR previews, `production` for the demo URL.
- **Migrations**: `wrangler d1 migrations apply perch --local|--remote`. `0001_init.sql`
  is generated from `db/schema.sql`.
- **CI**: GitHub Actions → typecheck, unit tests, build, `wrangler deploy --dry-run`.
- **Rollback**: `wrangler rollback` (Workers versions) + D1 time-travel
  (`wrangler d1 time-travel restore`) — mention in the demo as production-readiness.

## 13. Known limitations (state these, don't hide them)

1. Live availability is crowd-reported, not sensed; a 90-min-old report can be wrong.
   Mitigated by age + confidence display, not eliminated.
2. Opening hours use a JSON column; no holiday calendars, no timezone maths beyond
   `Europe/London`.
3. Geo search is bbox + haversine — fine to ~50 k venues, then needs geohash/R-tree.
4. Review sybil resistance is heuristic (one per account, report threshold). Real
   defence needs device/behaviour signals.
5. Offline map tiles are best-effort; the map is not usable cold-offline by design.
6. Photos are manually moderated.
7. Single-city assumption in seed data and copy.
8. No push notifications, no booking, no payments — deliberate non-goals for 30 h.
