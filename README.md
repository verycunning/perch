# Perch — find a free desk, right now

[![CI](https://github.com/verycunning/perch/actions/workflows/ci.yml/badge.svg)](https://github.com/verycunning/perch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-4338ca.svg)](LICENSE)

A PWA for finding free-to-use hotdesks in public buildings, cafés and libraries — with
**live seat reports**, **structured desk facts**, **operator-claimed listings** and a
**moderation console**.

> Google Maps tells you a café exists. **Perch tells you there's a free seat with power,
> quiet and wifi, 6 minutes away, reported 8 minutes ago.**

Status: **built and verified** — 78 API checks + 32 real-browser checks, all green.

```
npm install
npm run db:reset     # 43 venues, 133 reviews, live reports, 30 days of analytics
npm run dev          # → http://localhost:5173
```

**Requirements:** Node **22.5+** (`.nvmrc` pins 24). TypeScript runs through `tsx`,
so the server needs no build step — but note that Node's *built-in* type stripping is
not enabled in every distribution, which is exactly why `tsx` is a dependency.

> If `npm run dev` ever fails with an esbuild error, npm 11 blocked the package's
> postinstall: run `npm install-scripts approve esbuild && npm rebuild esbuild`.

**Demo accounts** (password `perchdemo123`, real PBKDF2 hashes in the seed):
`maya@perch.demo` user · `tom@perch.demo` operator (owns 2 venues) · `priya@perch.demo`
operator · `sam@perch.demo` admin. The login screen has one-tap chip buttons for each.

## Demo data

The seed is two layers, so the tests keep their fixtures and the demo still looks full:

| File | Contents |
|---|---|
| `db/seed.sql` | Hand-written core: the 4 demo accounts, 11 venues and the 14 reviews the test suites assert on |
| `db/seed-demo.sql` | **Generated** (`npm run seed:gen`): 28 more venues, 16 more users, ~120 reviews, live reports, offers, 30 days of analytics |

Result: **43 venues** (38 published, plus draft/rejected/suspended/archived for the admin
filters), **133 reviews** with a realistic score spread (95, 88, 85, 84, 81…), 9 venues
still on "New", ~50 live seat reports and ~1,800 analytics events so the operator
dashboard shows believable numbers.

> **Live reports decay after 90 minutes by design.** Seed at 10am and demo at 4pm and
> everything correctly reads "No reports". Re-warm before you go on stage:
>
> ```bash
> npm run demo:live    # keeps your data, just refreshes seat reports
> npm run db:reset     # or start from scratch
> ```
>
> The seed only generates fresh reports for venues that are **open** at that moment, so
> a late-evening demo honestly shows cafés as `CLOSED` — `friends-house-cafe`,
> `hoxton-holborn` and `festival-hall-foyer` are 24h so there is always something open.

---

## What's built

| Surface | Works |
|---|---|
| **Find** (`/`) | Geo search (bbox + haversine), 8 filters, 4 sort modes, URL-driven state, live status pills with age + confidence, sponsored slot injected at position 3 and labelled |
| **Venue** (`/venue/:slug`) | Live report panel, Perch Score, crowd-vs-venue desk facts, house rules, opening hours, offers, reviews with axis ratings, operator replies, save, directions deep link |
| **Check in** | 3-state bottom sheet, optimistic update, 30-min cooldown, idempotency keys, queues offline |
| **Review** | 1–5 overall + 4 axis ratings (same scale the venue uses), 1 per user per venue (re-submit = edit), staff blocked from reviewing their own venue |
| **Saved / Me** | Offline-capable saved list, own reviews, pending-write indicator, profile |
| **Operator** (`/ops`) | Multi-venue dashboard with 30-day stats, full listing editor (facts, rules, hours, accessibility), offers + sponsored requests, reviews inbox with replies, listing-completeness nudges |
| **Admin** (`/admin`) | Unified queue (venues, claims, reviews, ads), reason-required moderation, edit/verify/suspend, users & roles, config with the ad kill switch, metrics, audit log |
| **PWA** | Installable, service worker with per-resource strategies, offline shell + saved list, queued writes flushed on reconnect, `maskable` icons |

Nice details worth pointing at in a demo:

- **A closed venue never shows "seats free".** It shows `CLOSED` and "live reports pause
  while closed" — a stale green dot is worse than none.
- **Sponsored results can't be bought into a lie.** Ads are capped at 1 per 10, always
  labelled, never first, and never shown for a venue that is shut or full.
- **"Venue says" vs "visitors say"** are two columns, not one blended score — the
  disagreement is the useful signal.
- **Moderation needs a reason**, and every privileged action lands in `audit_log`.

## Verification

```bash
npm run verify        # resets the DB, runs the API suite, resets, runs the browser suite
npm run typecheck
```

- `scripts/smoke.mjs` — 78 assertions: auth/RBAC, rate limits, review rules,
  claim approval, ad policy, CSRF, auto-hide on reports.
- `scripts/browser-check.mjs` — drives headless Chrome through all three roles at
  390×844 and 1280×900, asserts UI state, fails on console errors or 4xx/5xx.
- `shots/` — screenshots produced by the browser run.

## Architecture

One codebase, two runtimes, one SQLite schema:

```
React 19 + Vite 8 + TS        →  PWA (installable, offline-tolerant)
Hono 4                        →  API
node:sqlite  ──or──  D1        →  same SQL either way
Leaflet + OSM-derived tiles   →  map (provider-agnostic, env-var swap)
```

`src/server/index.node.ts` serves the API **and** the client from one process (Vite
middleware in dev, `dist/` in production), so local work needs no cloud account.
`src/server/index.worker.ts` is the same app on Workers with a D1 binding.

```
npm run dev       # single process, HMR + API on :5173
npm run build && npm start        # production build on :8787
npm run db:reset                 # rebuild .data/perch.db from db/*.sql
npm run verify                   # full test run
```

### Deploying to Cloudflare

```bash
wrangler d1 create perch          # put database_id into wrangler.jsonc
wrangler d1 migrations apply perch --remote
npm run build && wrangler deploy
```

Set `VITE_MAP_TILES_URL` + `VITE_MAP_ATTRIBUTION` at build time for a production tile
provider — see [docs/05-mapping-decision.md](docs/05-mapping-decision.md). The default
`tile.openstreetmap.org` fallback is for local development only.

## Running in a GitHub Codespace

Yes — open the repo → **Code ▾ → Codespaces → Create codespace**. The checked-in
`.devcontainer/devcontainer.json` gives you Node 24, runs `npm install && npm run db:reset`
on creation, and forwards both ports.

| Port | Command | Use |
|---|---|---|
| **5173** | `npm run dev` | Hot reload, API + UI in one process |
| **8787** | `npm run build && npm start` | Production build — service worker, install prompt, offline |

Codespaces serves it at `https://<codespace>-5173.app.github.dev`. That is an **HTTPS
origin**, so it counts as a secure context: the service worker registers, the PWA
installs, and offline works — **including on a phone**. It is the easiest way to demo the
PWA on a real device without a tunnel or a LAN IP.

Two things that will otherwise waste your time:

- **Ports are private by default.** To send a link to a judge, open the **Ports** tab,
  right-click the port → *Port Visibility* → **Public**. (The demo holds no real user
  data; it is a seeded SQLite file.)
- **Vite blocks unknown hostnames** (DNS-rebinding protection) and would return
  `403 Blocked request` behind the Codespaces proxy. The common container domains
  (`.app.github.dev`, `.gitpod.io`, `.codesandbox.io`, `.trycloudflare.com`) are
  allow-listed in `vite.config.ts`; for anything else set
  `VITE_ALLOWED_HOSTS="my.host,other.host"`. Unknown hosts still get a 403, deliberately.

Other notes: the browser suite needs Chrome, which container images usually lack — so
`npm run verify` prints a skip notice and still runs the 78 API checks. Data lives in
`.data/perch.db`, which survives a Codespace **stop** but not a **rebuild** — `npm run
db:reset` restores it in a second. And stop the Codespace when you are done; the free
tier is metered in core-hours.

## Honest gaps

| Not built | Why / what to do |
|---|---|
| **Photo uploads** | Cut first (build plan §4). Cards use a category gradient tile instead. R2 wiring is designed in `03` §5.6. |
| **Email** (verification, digests) | Password auth only for the weekend; add a provider post-hackathon. |
| **Rate limiting across instances** | In-process limiter: correct for one instance, needs KV or the Rate Limiting binding for a fleet (`03` §4). |
| **Background Sync** | Safari has no support, so writes queue in `localStorage` and flush on `online`/`visibilitychange`. Same result, works everywhere. |
| **Push, booking, payments** | Deliberate non-goals (`01` §6.6). |
| **Map offline** | Tiles are cache-first best-effort; the list always works. PMTiles-on-R2 is the upgrade path. |

Two schema notes for anyone reading the docs first: a `claims` table was added (the
design referenced claim requests but the first schema draft had nowhere to store them),
and all timestamps are stored in SQLite's canonical `YYYY-MM-DD HH:MM:SS.SSS` form —
not ISO `…T…Z`, because `'T' > ' '` breaks every `datetime('now')` comparison.

## Docs

| Doc | Contents |
|---|---|
| [01 · Product Spec](docs/01-product-spec.md) | Problem, personas, MoSCoW requirements, domain rules, ad ethics, metrics, GDPR |
| [02 · UX & Interface Design](docs/02-ux-design.md) | IA, wireframes for all three roles, tokens, copy deck, WCAG checklist |
| [03 · Technical Design](docs/03-technical-design.md) | Architecture, data model, 36-endpoint API, ranking, PWA/offline, security |
| [04 · Build Plan](docs/04-build-plan.md) | Hour-by-hour plan, cut list, demo script, judge Q&A |
| [05 · Mapping Decision](docs/05-mapping-decision.md) | Tiles, geocoding, routing, offline — and why not `tile.openstreetmap.org` |
| [db/schema.sql](db/schema.sql) | 14 tables, 4 views, indexes |
| [db/seed.sql](db/seed.sql) | 10 real venues, 14 reviews, live reports at relative times |
| [db/seed-demo.sql](db/seed-demo.sql) | Generated: 32 more venues, 16 users, ~120 reviews, offers, analytics |

## License

MIT — see [LICENSE](LICENSE). The seed data is illustrative: venue names are real,
but prices, hours and reviews are demo values, not verified claims.
