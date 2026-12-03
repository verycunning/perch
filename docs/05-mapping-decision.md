# 05 · Mapping & Geodata Decision

**Status:** decided for the hackathon · **Supersedes:** "Leaflet + OSM tiles" in `README`/`03`

---

## 0. TL;DR

"Which mapping service?" is really five separate decisions. Pick them separately or you
will overpay in time for capabilities you don't need.

| Capability | Decision | Why |
|---|---|---|
| **Basemap tiles** | **MapTiler free tier** (raster, OSM-derived) | Permits app use, one key, free tier dwarfs hackathon traffic. `osm.org` tiles are not for products. |
| **Map rendering** | **Leaflet 1.9** + `react-leaflet`, lazy route | 42 KB, no token lock-in, `L.marker` clustering is a solved problem |
| **"Where am I"** | Browser **Geolocation API** | Not a service at all — don't buy one |
| **Distance / nearest sort** | **Own haversine in SQL** | Already in `03` §2.1; zero API calls, works offline |
| **Address → coords** | **`postcodes.io`** (UK postcodes) + provider geocoder (free text), server-side + cached | Free, keyless, and policy-compliant for our volume |
| **Routing / walk time** | **None** — deep link to Google/Apple Maps | Saves 4–6 h. We display straight-line distance, not fake ETAs |
| **Offline map** | SW tile cache + **"save this area"** precache (P0); PMTiles-on-R2 (stretch) | Raster can only cache what's been fetched — so fetch deliberately |

Cost for the whole demo: **£0**, one API key, ~1 h of setup.

## 1. Why not the obvious choice (`tile.openstreetmap.org`)

The current docs said "Leaflet + OSM tiles". It works instantly with zero signup, which
is exactly why it ends up in hackathon projects — and it's the one decision here that
can fail on stage or breach a policy.

The OSM Foundation runs those tile servers on donated infrastructure. Their tile usage
policy is aimed at *human-scale, low-volume* use and explicitly discourages using them
as the tile backend of an application that is distributed to many users. In practice:

- **Bulk downloading and prefetching are forbidden** — which kills our "save this area
  offline" feature if we build it on their servers.
- Requests must carry a **descriptive User-Agent or Referer** identifying the app
  (browsers send Referer; scripts must set UA).
- **Attribution is mandatory** and must be visible: "© OpenStreetMap contributors".
- They **rate-limit and block** heavy or anonymous traffic, without notice. A popular
  demo link can get you blocked mid-judging.
- **No SLA.** None.

So: fine for `localhost` and mock data, **not** for the deployed demo URL. Correct move
is to keep OSM as the *data* source (which is free, ODbL, and excellent) and get
*serving* from a provider whose business is serving.

## 2. Why not Google Maps or Mapbox

| Option | Why not for this build |
|---|---|
| **Google Maps** | Billing + card required; ToS forbids caching tiles, forbids rendering its tiles in a non-Google map (so no Leaflet — you must use the Google SDK), and restricts using its data to build a competing place index — which is literally our product. Wrong tool, wrong terms. |
| **Mapbox GL JS** | Excellent, but GL JS v2+ is proprietary-licensed and token-gated; card on file; lock-in on styling. More capability than we need. |
| **Apple MapKit JS** | Apple Developer account + server-side JWT signing. An hour of yak-shaving for nothing. |
| **MapLibre + PMTiles** | Technically the *best* answer for offline and cost (single file on R2, no egress fees) — but ~4 h of setup and a city extract. Kept as the post-hackathon upgrade, see §6. |

None are wrong in general. All add a payment method and a failure mode on demo day.

## 3. The setup we'll ship

```
src/client/lib/mapConfig.ts        ← the whole decision lives here
  VITE_MAP_TILES_URL   = https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=…
  VITE_MAP_TILES_KEY   = <key, referrer-restricted>
  VITE_MAP_ATTRIBUTION = '© OpenStreetMap contributors © MapTiler'
  VITE_MAP_MAX_ZOOM    = 19
```

Rules:

1. **Two tile sets, one config.** `osm` (dev, no key) and `maptiler` (deployed). Switching
   is an env var, not a code change — if a provider blocks us at 3am we flip it.
2. **Restrict the key by HTTP referrer** in the provider dashboard (`localhost:5173`,
   `perch.example.workers.dev`). A client-side map key is *public by definition* — it
   ships in the bundle. Restriction is the only real control; never treat it as a secret,
   never put it in `wrangler secret` and imagine it's hidden.
3. **Never proxy tiles through the Worker.** It breaks most providers' terms, blows up
   your request count, and adds nothing. Tiles go browser → provider directly.
4. **Attribution on the map itself**, not in a footer — bottom-right, 11 px, always
   visible, non-dismissible. This is an ODbL licence condition, not a courtesy. Add it to
   the QA checklist.
5. **No prefetch** beyond the current viewport + 1 zoom level. `maxZoom: 19`,
   `detectRetina: true` (ask for `@2x` tiles rather than over-zooming).
6. **Fail visibly.** Count `tileerror` events; after 6, show the banner
   *"Map unavailable — showing list"* and let the user carry on. This is already the
   design principle from `02` §1.2.

## 4. Geocoding — the part everyone forgets until hour 20

Venue creation needs "address → lat/lng". That is a *different* service from tiles, with
different rate limits and terms. Three paths:

| Input | Service | Notes |
|---|---|---|
| UK postcode (`WC1H 9RE`) | **`api.postcodes.io`** | Free, keyless, open data (OGL), UK-only. Covers ~95% of UK venue entry. Cache in KV 30 days. |
| Free-text address / venue name | **Provider geocoder** (MapTiler/Geoapify — same key as tiles) | One dashboard, clear terms, free tier is plenty |
| Fallback | **Photon** or **Nominatim** | Only if the above fail. Nominatim's public instance allows **max ~1 req/s**, requires a descriptive `User-Agent` with contact details, forbids client-side autocomplete, and demands caching. Never call it per keystroke. |

Implementation rules:

- Geocode **server-side, on submit**, debounced — never on every keystroke against a
  public instance.
- **Cache aggressively** (KV key = normalised query, TTL 30 d). The same 200 venues get
  looked up repeatedly; a cache turns a rate-limit problem into a non-problem.
- **The pin is the source of truth.** Geocoding pre-fills; the operator drags the marker
  and must tick *"the pin is on the door"*. This is also how we catch the classic
  "geocoder returned the centroid of the postcode district" error that would put a café
  in the middle of a park.
- Store what we resolved it with (`geocode_source`, `geocode_confidence`) if we have
  time — it makes bad pins debuggable instead of mysterious.

## 5. Directions: don't build routing

A routing engine (OSRM/Valhalla/GraphHopper) is a day of work, a hosting problem, and a
worse experience than the app the user already has installed.

```ts
// Universal links — open the native app, fall back to the web map
google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`
apple:  `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`
```

- Device-detect (`/iPhone|iPad|Macintosh/`) → Apple, else Google. One function.
- **Show "1.2 km away", not "12 min walk".** If we do show a walk time, derive it as
  `distance / 4.8 km/h` and label it **"~15 min walk"** — an estimate, not a route.
  Implying real routing we don't do is the kind of small dishonesty the rest of this
  design avoids.
- Every `directions_click` fires an `analytics_events` row — that's a core operator metric
  and costs nothing to instrument here.

## 6. Offline: the honest mechanics

A service worker can only cache tiles that have been fetched. On raster tiles you cannot
"download the map" without downloading it. So:

**P0 — "save this area" (do this, it's the demo beat)**

1. On first successful map open for a location, silently precache the tiles covering a
   **1.5 km radius at z13–z16** — roughly 40–120 tiles, ~1–3 MB.
2. Also precache an area when the user saves a venue in it.
3. Workbox: route on the tile host → `CacheFirst`, 7 d, `maxEntries: 500`,
   dedicated cache `map-tiles-v1` so clearing it doesn't nuke the app shell.
4. Do **not** precache at `install`. It's megabytes the user may never want, and
   user-initiated fetching is what keeps us on the right side of provider terms.

**Stretch — PMTiles on R2 + MapLibre GL**

One `.pmtiles` file of a city extract in R2, range-requested by MapLibre, OSM-derived,
**no per-tile cost and no egress fees on R2**, true vector offline, and no third party
who can block us mid-demo. It's the technically superior answer and the right
post-hackathon path (`04` §10). It costs ~4 h and a MapLibre swap — which is why the map
rendering sits behind a `MapCanvas` component and `mapConfig`, not scattered
`<TileLayer>` props.

## 7. Cost & effort

| Option | Setup | Cost | Offline | Risk |
|---|---|---|---|---|
| **Leaflet + MapTiler (chosen)** | ~1 h | £0 on free tier | Cache-only + area precache | Low |
| Leaflet + Stadia / Thunderforest | ~1 h | £0 non-commercial tier — *check terms* | Cache-only | Low |
| Leaflet + `tile.openstreetmap.org` | 15 min | £0 | Cache-only | **High** — policy breach, can be blocked |
| MapLibre + PMTiles on R2 | ~4 h | ~£0 (R2 storage) | **True** vector offline | Medium (setup) |
| Mapbox GL JS | ~1.5 h | Free tier, card required | Cache-only | Medium (licence/lock-in) |
| Google Maps SDK | ~1 h | Billing required, per-load | Not permitted | **High** (ToS + cost) |

Confirm current free-tier limits in the provider dashboard before relying on a number —
they change, and the only number that matters is "more than 200 demo users".

## 8. Decision

> **Leaflet + MapTiler raster tiles (OSM data), key restricted by referrer; `postcodes.io`
> for UK postcodes plus the provider geocoder for free text, server-side and cached;
> directions via deep links; tiles precached for a 1.5 km radius on intent.**

Backed by an env-var switch and a `MapCanvas` abstraction so a provider outage on demo
day is a 60-second change, and by the list-first design so a total tile failure costs one
demo beat rather than the demo.

**Demo-day contingency:** the recorded backup video; `MAP_TILES=osm` as the emergency
fallback (short-lived, clearly a local-dev config); and the *"Show list instead"* button,
which is already in the UI spec.
