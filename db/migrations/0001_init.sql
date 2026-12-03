-- ===========================================================================
--  Perch — D1 / SQLite schema
--  Applied with:  wrangler d1 migrations apply perch --local
--
--  CONVENTIONS
--  * IDs are TEXT (UUIDv4 in the app; readable ids in db/seed.sql for demo
--    legibility).
--  * Timestamps are UTC strings in SQLite's canonical form
--    "YYYY-MM-DD HH:MM:SS.SSS" (space separator, no trailing Z). This matters:
--    SQLite's datetime()/strftime() helpers and lexicographic comparison agree
--    on this format. An ISO-8601 "…T…Z" string sorts incorrectly against
--    datetime('now') because 'T' > ' '. The API layer converts to ISO-8601 with
--    a Z suffix on the way out.
--  * Booleans are INTEGER 0/1. Booleans have no native SQLite type.
--  * Desk facts (wifi/power/quiet/welcome) use the SAME 1..5 scale for operator
--    declarations and visitor reviews. One taxonomy, per the product spec.
-- ===========================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- accounts --

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  display_name   TEXT NOT NULL,
  password_hash  TEXT NOT NULL,              -- pbkdf2$<iters>$<salt_b64>$<hash_b64>
  role           TEXT NOT NULL DEFAULT 'user'
                 CHECK (role IN ('user','operator','admin')),
  avatar_key     TEXT,
  home_lat       REAL,                       -- optional, opt-in only
  home_lng       REAL,
  status         TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','suspended','deleted')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  last_seen_at   TEXT
);
CREATE INDEX idx_users_role ON users(role);

-- Opaque session tokens. id = SHA-256(token); the raw token never hits the DB.
CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  expires_at  TEXT NOT NULL,
  user_agent  TEXT,
  ip_hash     TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id, expires_at);

-- ------------------------------------------------------------------ venues --

CREATE TABLE venues (
  id                  TEXT PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  category            TEXT NOT NULL
                      CHECK (category IN ('cafe','library','coworking',
                                          'hotel_lobby','museum','community_hall',
                                          'bar','other')),

  description         TEXT,                  -- 1-3 sentences, what it's like
  seat_tip            TEXT,                  -- "Head to the mezzanine"

  address_line1       TEXT NOT NULL,
  address_line2       TEXT,
  city                TEXT NOT NULL,
  postcode            TEXT NOT NULL,
  country             TEXT NOT NULL DEFAULT 'GB',
  lat                 REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                 REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  geohash             TEXT NOT NULL,         -- 7 chars ~= 153 m cell

  phone               TEXT,
  website             TEXT,

  -- house rules: the operator's control surface (spec 7.1)
  price_note          TEXT,                  -- "Free. Buy a drink to use a table."
  buy_in_required     INTEGER NOT NULL DEFAULT 0 CHECK (buy_in_required IN (0,1)),
  min_spend_gbp       REAL,
  total_seats         INTEGER,
  desk_seats          INTEGER,               -- laptop-suitable seats
  time_limit_minutes  INTEGER,

  -- desk facts, 1..5, higher = better for working
  wifi                INTEGER NOT NULL DEFAULT 3 CHECK (wifi    BETWEEN 1 AND 5),
  power               INTEGER NOT NULL DEFAULT 3 CHECK (power   BETWEEN 1 AND 5),
  quiet               INTEGER NOT NULL DEFAULT 3 CHECK (quiet   BETWEEN 1 AND 5),
  welcome             INTEGER NOT NULL DEFAULT 3 CHECK (welcome BETWEEN 1 AND 5),

  -- accessibility: declared by the venue, never audited by us
  step_free           INTEGER NOT NULL DEFAULT 0 CHECK (step_free IN (0,1)),
  accessible_toilet   INTEGER NOT NULL DEFAULT 0 CHECK (accessible_toilet IN (0,1)),
  has_toilets         INTEGER NOT NULL DEFAULT 1 CHECK (has_toilets IN (0,1)),

  opening_hours       TEXT NOT NULL DEFAULT '{}',   -- JSON {mon:[[open,close]],…}
  timezone            TEXT NOT NULL DEFAULT 'Europe/London',

  photo_key           TEXT,                  -- R2 key for the primary photo

  status              TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','pending','published',
                                        'rejected','suspended','archived')),
  rejection_reason    TEXT,
  suspend_reason      TEXT,
  verified            INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  verified_at         TEXT,
  verified_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  featured_weight     INTEGER NOT NULL DEFAULT 0,

  completeness        REAL NOT NULL DEFAULT 0,  -- 0..1, recomputed on write
  checkin_radius_m    INTEGER NOT NULL DEFAULT 150,

  created_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  published_at        TEXT
);
CREATE INDEX idx_venues_geo     ON venues(status, lat, lng);
CREATE INDEX idx_venues_geohash ON venues(geohash);
CREATE INDEX idx_venues_status  ON venues(status, created_at DESC);
CREATE INDEX idx_venues_cat     ON venues(category, status);

-- Who may manage a venue (one owner, many managers)
CREATE TABLE venue_members (
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'manager' CHECK (role IN ('owner','manager')),
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (venue_id, user_id)
);
CREATE INDEX idx_members_user ON venue_members(user_id);

-- Ownership requests. A claim is never auto-granted unless an admin approves it
-- (public-sector venues need sign-off, and fake claims are the #1 trust risk).
CREATE TABLE claims (
  id          TEXT PRIMARY KEY,
  venue_id    TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  evidence    TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','approved','rejected')),
  reason      TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_claims_status ON claims(status, created_at);
CREATE UNIQUE INDEX idx_claims_unique_pending
  ON claims(venue_id, user_id) WHERE status = 'pending';

CREATE TABLE venue_photos (
  id         TEXT PRIMARY KEY,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  r2_key     TEXT NOT NULL,
  caption    TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending','approved','rejected')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_photos_venue ON venue_photos(venue_id, status, sort_order);

-- ------------------------------------------------------- live availability --

CREATE TABLE availability_reports (
  id              TEXT PRIMARY KEY,
  venue_id        TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
  state           TEXT NOT NULL
                  CHECK (state IN ('seats_free','filling_up','no_seats')),
  note            TEXT,
  source          TEXT NOT NULL DEFAULT 'user'
                  CHECK (source IN ('user','operator','seed')),
  idempotency_key TEXT UNIQUE,               -- replay protection for offline sync
  ip_hash         TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_reports_venue_time ON availability_reports(venue_id, created_at DESC);
CREATE INDEX idx_reports_user_time  ON availability_reports(user_id, created_at DESC);

-- ----------------------------------------------------------------- reviews --

CREATE TABLE reviews (
  id                TEXT PRIMARY KEY,
  venue_id          TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  user_id           TEXT REFERENCES users(id) ON DELETE SET NULL,  -- null after erasure
  rating            INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  wifi              INTEGER CHECK (wifi    BETWEEN 1 AND 5),
  power             INTEGER CHECK (power   BETWEEN 1 AND 5),
  quiet             INTEGER CHECK (quiet   BETWEEN 1 AND 5),
  welcome           INTEGER CHECK (welcome BETWEEN 1 AND 5),
  title             TEXT,
  body              TEXT NOT NULL CHECK (length(body) BETWEEN 20 AND 2000),
  visited_on        TEXT,                    -- YYYY-MM-DD, optional
  spend_gbp         REAL,
  status            TEXT NOT NULL DEFAULT 'published'
                    CHECK (status IN ('published','hidden','removed')),
  hidden_reason     TEXT,
  helpful_count     INTEGER NOT NULL DEFAULT 0,
  operator_reply    TEXT,
  operator_replied_at TEXT,
  operator_replied_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
-- one active review per user per venue (partial: allows orphaned/erased rows)
CREATE UNIQUE INDEX idx_reviews_unique_user
  ON reviews(venue_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_reviews_venue ON reviews(venue_id, status, created_at DESC);
CREATE INDEX idx_reviews_user  ON reviews(user_id, created_at DESC);

CREATE TABLE saved_venues (
  user_id    TEXT NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  venue_id   TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  PRIMARY KEY (user_id, venue_id)
);

-- ------------------------------------------------------ offers and adverts --

CREATE TABLE offers (
  id               TEXT PRIMARY KEY,
  venue_id         TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  created_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind             TEXT NOT NULL DEFAULT 'offer'
                   CHECK (kind IN ('offer','sponsored','event')),
  title            TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 60),
  body             TEXT CHECK (length(body) <= 200),
  cta_label        TEXT,
  cta_url          TEXT,
  starts_at        TEXT NOT NULL,
  ends_at          TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','pending_review','active',
                                     'paused','expired','rejected')),
  rejection_reason TEXT,
  placement_weight INTEGER NOT NULL DEFAULT 0,
  impressions      INTEGER NOT NULL DEFAULT 0,
  clicks           INTEGER NOT NULL DEFAULT 0,
  reviewed_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at      TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_offers_venue  ON offers(venue_id, status, ends_at);
CREATE INDEX idx_offers_status ON offers(status, kind, ends_at);

-- ------------------------------------------------------ trust and safety ----

CREATE TABLE content_reports (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('venue','review','offer','user')),
  subject_id   TEXT NOT NULL,
  reason       TEXT NOT NULL
               CHECK (reason IN ('spam','offensive','inaccurate','not_free',
                                 'closed','unsafe','other')),
  detail       TEXT,
  status       TEXT NOT NULL DEFAULT 'open'
               CHECK (status IN ('open','actioned','dismissed')),
  resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolved_at  TEXT,
  resolution   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_reports_status  ON content_reports(status, created_at);
CREATE INDEX idx_reports_subject ON content_reports(subject_type, subject_id);

-- Append-only. No UPDATE or DELETE endpoints exist for this table.
CREATE TABLE audit_log (
  id           TEXT PRIMARY KEY,
  actor_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_email  TEXT,                        -- denormalised so it survives deletion
  action       TEXT NOT NULL,               -- venue.approve, review.hide, user.role…
  subject_type TEXT NOT NULL,
  subject_id   TEXT NOT NULL,
  before_json  TEXT,
  after_json   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_audit_subject ON audit_log(subject_type, subject_id, created_at DESC);
CREATE INDEX idx_audit_actor   ON audit_log(actor_id, created_at DESC);

-- ------------------------------------------------------------- analytics ---

CREATE TABLE analytics_events (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL
             CHECK (type IN ('view','directions_click','offer_impression',
                             'offer_click','checkin','review_posted','search')),
  venue_id   TEXT REFERENCES venues(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES users(id)  ON DELETE SET NULL,
  offer_id   TEXT REFERENCES offers(id) ON DELETE CASCADE,
  meta       TEXT,                          -- JSON; lat/lng rounded to 2dp
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now'))
);
CREATE INDEX idx_events_venue ON analytics_events(venue_id, type, created_at DESC);
CREATE INDEX idx_events_type  ON analytics_events(type, created_at DESC);

-- -------------------------------------------------------------- settings ---

CREATE TABLE app_config (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  type       TEXT NOT NULL DEFAULT 'string'
             CHECK (type IN ('string','int','bool','json')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

-- ===========================================================================
--  Derived views — the read path uses these so scoring logic lives in one place
-- ===========================================================================

-- Crowd statistics per venue (published reviews only)
CREATE VIEW v_venue_stats AS
SELECT
  v.id                                            AS venue_id,
  COUNT(r.id)                                     AS review_count,
  AVG(r.rating)                                   AS avg_rating,
  AVG(r.wifi)                                     AS wifi_avg,
  AVG(r.power)                                    AS power_avg,
  AVG(r.quiet)                                    AS quiet_avg,
  AVG(r.welcome)                                  AS welcome_avg,
  CASE WHEN COUNT(r.id) >= 3 THEN CAST(ROUND(20.0 * (
         COALESCE(AVG(r.wifi),0) + COALESCE(AVG(r.power),0) +
         COALESCE(AVG(r.quiet),0) + COALESCE(AVG(r.welcome),0)
       ) / 4.0) AS INTEGER) END                   AS perch_score
FROM venues v
LEFT JOIN reviews r ON r.venue_id = v.id AND r.status = 'published'
GROUP BY v.id;

-- Latest check-in per venue inside the decay window (spec 7.3)
CREATE VIEW v_venue_live AS
SELECT venue_id, state, source, created_at, report_count, count_30, age_min
FROM (
  SELECT
    venue_id, state, source, created_at,
    ROW_NUMBER() OVER (PARTITION BY venue_id ORDER BY created_at DESC) AS rn,
    COUNT(*) OVER (PARTITION BY venue_id) AS report_count,
    SUM(CASE WHEN created_at > datetime('now','-30 minutes') THEN 1 ELSE 0 END)
      OVER (PARTITION BY venue_id) AS count_30,
    CAST((strftime('%s','now') - strftime('%s', created_at)) / 60 AS INTEGER) AS age_min
  FROM availability_reports
  WHERE created_at > datetime('now','-90 minutes')
) WHERE rn = 1;

-- Currently running, approved promotions
CREATE VIEW v_active_offers AS
SELECT o.*, v.slug AS venue_slug, v.name AS venue_name, v.status AS venue_status
FROM offers o
JOIN venues v ON v.id = o.venue_id
WHERE o.status = 'active'
  AND o.starts_at <= datetime('now')
  AND o.ends_at   >  datetime('now')
  AND v.status    = 'published';

-- Unified moderation queue
CREATE VIEW v_moderation_queue AS
SELECT 'venue' AS item_type, v.id AS subject_id, v.name AS title,
       COALESCE(v.description,'') AS excerpt, v.created_at AS submitted_at,
       (SELECT COUNT(*) FROM content_reports c
         WHERE c.subject_type='venue' AND c.subject_id=v.id AND c.status='open') AS report_count
FROM venues v WHERE v.status = 'pending'
UNION ALL
SELECT 'review', r.id, COALESCE(r.title, substr(r.body,1,80)),
       substr(r.body,1,240), r.created_at,
       (SELECT COUNT(*) FROM content_reports c
         WHERE c.subject_type='review' AND c.subject_id=r.id AND c.status='open')
FROM reviews r
WHERE r.status = 'hidden'
   OR EXISTS (SELECT 1 FROM content_reports c
              WHERE c.subject_type='review' AND c.subject_id=r.id AND c.status='open')
UNION ALL
SELECT 'offer', o.id, o.title, COALESCE(o.body,''), o.created_at,
       (SELECT COUNT(*) FROM content_reports c
         WHERE c.subject_type='offer' AND c.subject_id=o.id AND c.status='open')
FROM offers o WHERE o.status = 'pending_review'
ORDER BY report_count DESC, submitted_at ASC;

-- ------------------------------------------------------------------ config --

INSERT INTO app_config (key, value, type) VALUES
  ('sponsored_per_page',        '1',    'int'),
  ('ads_enabled',               'true', 'bool'),
  ('auto_hide_report_threshold','3',    'int'),
  ('checkin_decay_minutes',     '90',   'int'),
  ('require_venue_approval',    'true', 'bool'),
  ('max_search_radius_m',       '10000','int'),
  ('checkin_cooldown_minutes',  '30',   'int');
