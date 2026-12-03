import { Hono } from 'hono';
import type { Context } from 'hono';
import type { DB, Params } from './db.ts';
import {
  bbox, completenessOf, deriveLive, geohashEncode, haversineM, openState, parseHours,
  perchScore, rankScore, toIso,
} from './domain.ts';
import {
  clean, clientKey, forbidden, HttpError, isHttps, limit, notFound, nowSql, rateLimited,
  readCookie, uid, unauth, ValidationError, vEmail, vInt, vOneOf, vStr, badRequest, conflict,
} from './util.ts';
import * as A from './auth.ts';

const DEFAULT_CENTER = { lat: 51.5246, lng: -0.134 };
const COOKIE_NAME = 'perch_session';

type JSONBody = Record<string, any>;

// ---------------------------------------------------------------------------
// shaping
// ---------------------------------------------------------------------------

const num = (v: any) => (v == null ? null : Number(v));

function shapeVenue(r: any, lat: number, lng: number, saved = false) {
  const hours = parseHours(r.opening_hours);
  const st = openState(hours, r.timezone || 'Europe/London');
  const live = deriveLive(
    r.live_state
      ? { state: r.live_state, age_min: r.live_age, report_count: r.live_reports, count_30: r.live_30, source: r.live_source }
      : null,
  );
  const reviewCount = Number(r.review_count ?? 0);
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    category: r.category,
    description: r.description,
    seat_tip: r.seat_tip,
    address_line1: r.address_line1,
    address_line2: r.address_line2 ?? null,
    city: r.city,
    postcode: r.postcode,
    lat: Number(r.lat),
    lng: Number(r.lng),
    price_note: r.price_note,
    buy_in_required: Number(r.buy_in_required ?? 0),
    min_spend_gbp: num(r.min_spend_gbp),
    total_seats: num(r.total_seats),
    desk_seats: num(r.desk_seats),
    time_limit_minutes: num(r.time_limit_minutes),
    wifi: Number(r.wifi),
    power: Number(r.power),
    quiet: Number(r.quiet),
    welcome: Number(r.welcome),
    step_free: Number(r.step_free ?? 0),
    accessible_toilet: Number(r.accessible_toilet ?? 0),
    has_toilets: Number(r.has_toilets ?? 1),
    opening_hours: r.opening_hours ?? '{}',
    status: r.status,
    verified: Number(r.verified ?? 0),
    completeness: Number(r.completeness ?? 0),
    review_count: reviewCount,
    avg_rating: num(r.avg_rating),
    perch_score: num(r.perch_score),
    wifi_avg: num(r.wifi_avg),
    power_avg: num(r.power_avg),
    quiet_avg: num(r.quiet_avg),
    welcome_avg: num(r.welcome_avg),
    distance_m: haversineM(lat, lng, Number(r.lat), Number(r.lng)),
    open_now: st.open,
    hours_known: st.known,
    closes_at: st.closes_at,
    live,
    saved,
    sponsored: false,
  };
}

function shapeReview(r: any) {
  return {
    id: r.id,
    venue_id: r.venue_id,
    user_id: r.user_id,
    display_name: r.display_name ?? 'Former user',
    rating: Number(r.rating),
    wifi: num(r.wifi),
    power: num(r.power),
    quiet: num(r.quiet),
    welcome: num(r.welcome),
    title: r.title,
    body: r.body,
    visited_on: r.visited_on,
    spend_gbp: num(r.spend_gbp),
    status: r.status,
    helpful_count: Number(r.helpful_count ?? 0),
    operator_reply: r.operator_reply,
    operator_replied_at: toIso(r.operator_replied_at),
    created_at: toIso(r.created_at),
  };
}

const VENUE_SELECT = `
  SELECT v.*,
         COALESCE(s.review_count, 0) AS review_count,
         s.avg_rating, s.perch_score,
         s.wifi_avg, s.power_avg, s.quiet_avg, s.welcome_avg,
         l.state AS live_state, l.age_min AS live_age, l.report_count AS live_reports,
         l.count_30 AS live_30, l.source AS live_source
    FROM venues v
    LEFT JOIN v_venue_stats s ON s.venue_id = v.id
    LEFT JOIN v_venue_live  l ON l.venue_id = v.id`;

async function configMap(db: DB): Promise<Record<string, string>> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM app_config');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function audit(
  db: DB, actor: A.SessionUser | null, action: string, subjectType: string,
  subjectId: string, before: unknown = null, after: unknown = null,
) {
  await db.run(
    `INSERT INTO audit_log (id, actor_id, actor_email, action, subject_type, subject_id, before_json, after_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid('au_'), actor?.id ?? null, actor?.email ?? null, action, subjectType, subjectId,
      before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null],
  );
}

async function event(db: DB, type: string, opts: { venue_id?: string | null; user_id?: string | null; offer_id?: string | null; meta?: unknown }) {
  try {
    await db.run(
      'INSERT INTO analytics_events (id, type, venue_id, user_id, offer_id, meta) VALUES (?, ?, ?, ?, ?, ?)',
      [uid('e_'), type, opts.venue_id ?? null, opts.user_id ?? null, opts.offer_id ?? null,
        opts.meta ? JSON.stringify(opts.meta) : null],
    );
  } catch {
    /* analytics must never break a request */
  }
}

async function assertVenueMember(db: DB, user: A.SessionUser, venueId: string) {
  if (user.role === 'admin') return;
  const row = await db.get('SELECT 1 AS ok FROM venue_members WHERE venue_id = ? AND user_id = ?', [venueId, user.id]);
  if (!row) throw forbidden('You do not manage that venue.');
}

// ---------------------------------------------------------------------------

export function createApp(db: DB) {
  const app = new Hono();

  app.use('/api/*', async (c, next) => {
    c.header('x-request-id', crypto.randomUUID());
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');

    // CSRF: SameSite=Lax plus an Origin check on state-changing verbs.
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      if (origin) {
        try {
          const o = new URL(origin);
          if (o.host !== c.req.header('host')) throw forbidden('Origin does not match this host.');
        } catch {
          throw forbidden('Bad Origin header.');
        }
      }
    }
    await next();
  });

  app.onError((err, c) => {
    if (err instanceof ValidationError) {
      return c.json({ error: { code: 'VALIDATION_FAILED', message: 'Please check the highlighted fields.', fields: err.fields } }, 422);
    }
    if (err instanceof HttpError) {
      return c.json({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } }, err.status as any);
    }
    console.error('[api]', err);
    return c.json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } }, 500);
  });

  // ---------------------------------------------------------------- health --

  app.get('/api/v1/health', async (c) => {
    const row = await db.get<{ ok: number }>('SELECT 1 AS ok');
    return c.json({ ok: !!row?.ok, runtime: 'sqlite', version: '0.1.0' });
  });

  app.get('/api/v1/meta/facets', async (c) => {
    const cfg = await configMap(db);
    return c.json({
      categories: ['cafe', 'library', 'coworking', 'hotel_lobby', 'museum', 'community_hall', 'bar', 'other'],
      config: {
        sponsored_per_page: Number(cfg.sponsored_per_page ?? 1),
        ads_enabled: cfg.ads_enabled !== 'false',
        checkin_cooldown_minutes: Number(cfg.checkin_cooldown_minutes ?? 30),
      },
    });
  });

  // ------------------------------------------------------------------ auth --

  app.post('/api/v1/auth/signup', async (c) => {
    const ip = clientKey(c.req.raw.headers);
    if (!limit(`signup:${ip}`, 10, 10 * 60_000)) throw rateLimited('Too many attempts. Try again in a few minutes.');

    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const email = vEmail(body.email);
    const password = vStr(body.password, 'password', { min: 10, max: 200 });
    const displayName = vStr(body.display_name, 'display_name', { min: 2, max: 40 });

    const exists = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (exists) throw conflict('That email already has an account — sign in instead.');

    const id = A.newUserId();
    await db.run(
      'INSERT INTO users (id, email, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [id, email, clean(displayName), await A.hashPassword(password), 'user'],
    );
    const token = await A.createSession(db, id, c.req.header('user-agent'));
    c.header('Set-Cookie', A.sessionCookie(token, isHttps(c.req.url, c.req.raw.headers)));
    const user = await db.get('SELECT id, email, display_name, role, created_at FROM users WHERE id = ?', [id]);
    return c.json({ user }, 201);
  });

  app.post('/api/v1/auth/login', async (c) => {
    const ip = clientKey(c.req.raw.headers);
    if (!limit(`login:${ip}`, 10, 10 * 60_000)) throw rateLimited('Too many sign-in attempts. Try again shortly.');

    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const row = await db.get<any>('SELECT * FROM users WHERE email = ?', [email]);
    // Always run a hash so a missing user is not obviously faster.
    const ok = row
      ? await A.verifyPassword(password, row.password_hash)
      : await A.verifyPassword(password, 'pbkdf2$210000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');

    if (!row || !ok) throw new HttpError(401, 'UNAUTHENTICATED', 'Email or password is incorrect.');
    if (row.status === 'suspended') throw forbidden('This account is suspended.');

    await db.run('UPDATE users SET last_seen_at = ' + nowSql() + ' WHERE id = ?', [row.id]);
    const token = await A.createSession(db, row.id, c.req.header('user-agent'));
    c.header('Set-Cookie', A.sessionCookie(token, isHttps(c.req.url, c.req.raw.headers)));
    return c.json({
      user: { id: row.id, email: row.email, display_name: row.display_name, role: row.role, created_at: toIso(row.created_at) },
    });
  });

  app.post('/api/v1/auth/logout', async (c) => {
    const token = readCookie(c.req.header('cookie'), COOKIE_NAME);
    if (token) await A.destroySession(db, token);
    c.header('Set-Cookie', A.clearCookie());
    return c.body(null, 204);
  });

  app.get('/api/v1/auth/me', async (c) => {
    const user = await A.currentUser(db, c.req.header('cookie'));
    return c.json({ user: user ?? null });
  });

  // --------------------------------------------------------------- search ---

  app.get('/api/v1/venues', async (c) => {
    const q = c.req.query();
    const lat = q.lat ? Number(q.lat) : DEFAULT_CENTER.lat;
    const lng = q.lng ? Number(q.lng) : DEFAULT_CENTER.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw badRequest('Invalid location.');

    const cfg = await configMap(db);
    const maxRadius = Number(cfg.max_search_radius_m ?? 10000);
    const radius = Math.min(Number(q.radius ?? 1500) || 1500, maxRadius);
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const limitN = Math.min(Math.max(1, Number(q.limit ?? 12) || 12), 50);

    const box = bbox(lat, lng, radius);
    const params: Params = [box.minLat, box.maxLat, box.minLng, box.maxLng];
    let sql = `${VENUE_SELECT} WHERE v.status = 'published' AND v.lat BETWEEN ? AND ? AND v.lng BETWEEN ? AND ?`;
    if (q.q) {
      sql += ' AND (v.name LIKE ? OR v.description LIKE ? OR v.city LIKE ?)';
      const like = `%${q.q}%`;
      params.push(like, like, like);
    }
    if (q.category) {
      sql += ' AND v.category = ?';
      params.push(q.category);
    }

    const rows = await db.all<any>(sql, params);
    const user = await A.currentUser(db, c.req.header('cookie'));

    let savedIds = new Set<string>();
    if (user) {
      const s = await db.all<{ venue_id: string }>('SELECT venue_id FROM saved_venues WHERE user_id = ?', [user.id]);
      savedIds = new Set(s.map((r) => r.venue_id));
    }

    // Effective axis value: what visitors say if anyone has said anything,
    // otherwise the venue's own claim. One taxonomy, two sources.
    const eff = (r: any, axis: string) => {
      const crowd = r[`${axis}_avg`];
      return crowd == null ? Number(r[axis]) : Number(crowd);
    };

    let items = rows
      .map((r) => shapeVenue(r, lat, lng, savedIds.has(r.id)))
      .filter((v: any) => v.distance_m <= radius);

    if (q.wifi) items = items.filter((v: any) => eff(rows.find((r) => r.id === v.id), 'wifi') >= Number(q.wifi));
    if (q.power) items = items.filter((v: any) => eff(rows.find((r) => r.id === v.id), 'power') >= Number(q.power));
    if (q.quiet) items = items.filter((v: any) => eff(rows.find((r) => r.id === v.id), 'quiet') >= Number(q.quiet));
    if (q.welcome) items = items.filter((v: any) => eff(rows.find((r) => r.id === v.id), 'welcome') >= Number(q.welcome));
    if (q.buy_in === 'false' || q.free === '1') items = items.filter((v: any) => !v.buy_in_required);
    if (q.step_free === '1') items = items.filter((v: any) => v.step_free === 1);
    if (q.open_now === '1') items = items.filter((v: any) => v.open_now);
    // "Seats free" must never include a venue that is shut — a live report from
    // before closing is not a seat you can sit in.
    if (q.live === '1') items = items.filter((v: any) => v.live.state === 'seats_free' && v.open_now);

    const byId = new Map(rows.map((r) => [r.id, r]));
    const sort = q.sort ?? 'best';
    const scored = items.map((v: any) => {
      const raw = byId.get(v.id)!;
      return {
        ...v,
        _rank: rankScore({
          avg_rating: v.avg_rating,
          review_count: v.review_count,
          live: v.live,
          distance_m: v.distance_m,
          open_now: v.open_now,
          completeness: Number(raw.completeness ?? 0),
        }),
      };
    });

    scored.sort((a: any, b: any) => {
      if (sort === 'nearest') return a.distance_m - b.distance_m;
      if (sort === 'rating') return (b.avg_rating ?? 0) - (a.avg_rating ?? 0) || b.review_count - a.review_count;
      if (sort === 'live') {
        const order = { seats_free: 0, filling_up: 1, unknown: 2, no_seats: 3 } as Record<string, number>;
        return order[a.live.state] - order[b.live.state] || a.distance_m - b.distance_m;
      }
      return b._rank - a._rank;
    });

    const total = scored.length;
    let pageItems: any[] = scored.slice((page - 1) * limitN, (page - 1) * limitN + limitN);
    let sponsoredSlot: number | null = null;

    // Sponsored injection — after organic ranking, never inside it (spec §7.7).
    // Only on "best": if the user explicitly asks for nearest/rating, money must
    // not reorder that. An ad that breaks a sort the user chose is a broken ad.
    if (page === 1 && sort === 'best' && cfg.ads_enabled !== 'false' && pageItems.length >= 3) {
      const sponsored = await db.all<any>(
        `SELECT o.id, o.venue_id FROM v_active_offers o WHERE o.kind = 'sponsored' LIMIT 20`,
      );
      const matchIdx = pageItems.findIndex((v) => sponsored.some((s) => s.venue_id === v.id) && v.live.state !== 'no_seats' && v.open_now);
      if (matchIdx >= 0) {
        const [v] = pageItems.splice(matchIdx, 1);
        v.sponsored = true;
        pageItems.splice(2, 0, v);
        sponsoredSlot = 2;
        const off = sponsored.find((s) => s.venue_id === v.id);
        if (off) void event(db, 'offer_impression', { venue_id: v.id, offer_id: off.id, user_id: user?.id });
      }
    }

    pageItems = pageItems.map(({ _rank, ...v }) => v);

    return c.json({
      items: pageItems,
      total,
      page,
      limit: limitN,
      sponsored_slot: sponsoredSlot,
      center: { lat, lng },
      radius,
    });
  });

  app.get('/api/v1/venues/:slug', async (c) => {
    const slug = c.req.param('slug');
    const user = await A.currentUser(db, c.req.header('cookie'));

    const row = await db.get<any>(`${VENUE_SELECT} WHERE v.slug = ?`, [slug]);
    if (!row) throw notFound('That venue does not exist.');

    const isOwner = user
      ? !!await db.get('SELECT 1 AS ok FROM venue_members WHERE venue_id = ? AND user_id = ?', [row.id, user.id])
      : false;
    if (row.status !== 'published' && !isOwner && user?.role !== 'admin') {
      throw notFound('That venue is not published.');
    }

    const lat = c.req.query('lat') ? Number(c.req.query('lat')) : DEFAULT_CENTER.lat;
    const lng = c.req.query('lng') ? Number(c.req.query('lng')) : DEFAULT_CENTER.lng;
    const venue = shapeVenue(row, lat, lng);

    if (user) {
      const s = await db.get('SELECT 1 AS ok FROM saved_venues WHERE user_id = ? AND venue_id = ?', [user.id, row.id]);
      venue.saved = !!s;
    }

    const offers = await db.all<any>(
      `SELECT id, venue_id, kind, title, body, cta_label, cta_url, starts_at, ends_at, status, impressions, clicks
         FROM v_active_offers WHERE venue_id = ?`,
      [row.id],
    );

    const reviews = await db.all<any>(
      `SELECT r.*, u.display_name FROM reviews r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.venue_id = ? AND r.status = 'published'
        ORDER BY r.created_at DESC LIMIT 3`,
      [row.id],
    );

    const breakdown = await db.all<any>(
      `SELECT rating, COUNT(*) n FROM reviews WHERE venue_id = ? AND status='published' GROUP BY rating`,
      [row.id],
    );

    void event(db, 'view', { venue_id: row.id, user_id: user?.id, meta: { source: c.req.query('src') ?? null } });

    return c.json({
      venue,
      offers: offers.map((o) => ({ ...o, starts_at: toIso(o.starts_at), ends_at: toIso(o.ends_at) })),
      reviews_preview: reviews.map(shapeReview),
      breakdown: Object.fromEntries(breakdown.map((b) => [b.rating, Number(b.n)])),
      is_owner: isOwner,
    });
  });

  app.get('/api/v1/venues/:slug/availability', async (c) => {
    const row = await db.get<any>('SELECT id FROM venues WHERE slug = ?', [c.req.param('slug')]);
    if (!row) throw notFound('That venue does not exist.');
    const live = await db.get<any>('SELECT * FROM v_venue_live WHERE venue_id = ?', [row.id]);
    return c.json({ live: deriveLive(live) });
  });

  app.get('/api/v1/venues/:slug/reviews', async (c) => {
    const row = await db.get<any>('SELECT id FROM venues WHERE slug = ?', [c.req.param('slug')]);
    if (!row) throw notFound('That venue does not exist.');
    const page = Math.max(1, Number(c.req.query('page') ?? 1) || 1);
    const limitN = Math.min(50, Number(c.req.query('limit') ?? 10) || 10);
    const sort = c.req.query('sort') === 'helpful' ? 'r.helpful_count DESC, r.created_at DESC' : 'r.created_at DESC';
    const items = await db.all<any>(
      `SELECT r.*, u.display_name FROM reviews r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.venue_id = ? AND r.status = 'published'
        ORDER BY ${sort} LIMIT ? OFFSET ?`,
      [row.id, limitN, (page - 1) * limitN],
    );
    const total = await db.get<any>(
      "SELECT COUNT(*) n FROM reviews WHERE venue_id = ? AND status = 'published'", [row.id],
    );
    return c.json({ items: items.map(shapeReview), total: Number(total?.n ?? 0), page });
  });

  // ----------------------------------------------------------- write: user --

  app.post('/api/v1/venues/:id/checkins', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const state = vOneOf(body.state, 'state', ['seats_free', 'filling_up', 'no_seats'] as const);
    const note = body.note ? clean(vStr(body.note, 'note', { min: 0, max: 140 })) : null;

    const venue = await db.get<any>('SELECT id FROM venues WHERE id = ?', [c.req.param('id')]);
    if (!venue) throw notFound('That venue does not exist.');

    const cfg = await configMap(db);
    const cooldown = Number(cfg.checkin_cooldown_minutes ?? 30);
    const recent = await db.get<any>(
      `SELECT created_at FROM availability_reports
        WHERE venue_id = ? AND user_id = ? AND created_at > datetime('now', ?)
        ORDER BY created_at DESC LIMIT 1`,
      [venue.id, user.id, `-${cooldown} minutes`],
    );
    if (recent && !body.idempotency_key) {
      const next = new Date(Date.now() + cooldown * 60_000).toISOString();
      throw new HttpError(429, 'RATE_LIMITED', `You reported this place recently. You can update it in ${cooldown} minutes.`, {
        venue_id: `Next report allowed at ${next}`,
      });
    }

    const id = uid('a_');
    if (body.idempotency_key) {
      const dup = await db.get('SELECT id FROM availability_reports WHERE idempotency_key = ?', [String(body.idempotency_key)]);
      if (dup) {
        const live0 = await db.get<any>('SELECT * FROM v_venue_live WHERE venue_id = ?', [venue.id]);
        return c.json({ live: deriveLive(live0), reused: true });
      }
    }

    await db.run(
      'INSERT INTO availability_reports (id, venue_id, user_id, state, note, source, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, venue.id, user.id, state, note, 'user', body.idempotency_key ? String(body.idempotency_key) : null],
    );
    void event(db, 'checkin', { venue_id: venue.id, user_id: user.id });

    const live = await db.get<any>('SELECT * FROM v_venue_live WHERE venue_id = ?', [venue.id]);
    return c.json({
      live: deriveLive(live),
      next_allowed_at: new Date(Date.now() + cooldown * 60_000).toISOString(),
    }, 201);
  });

  app.put('/api/v1/venues/:id/reviews', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;

    const venue = await db.get<any>('SELECT id FROM venues WHERE id = ?', [c.req.param('id')]);
    if (!venue) throw notFound('That venue does not exist.');

    // Venue staff may not review their own venue (spec §7.4).
    if (user.role !== 'admin') {
      const member = await db.get('SELECT 1 AS ok FROM venue_members WHERE venue_id = ? AND user_id = ?', [venue.id, user.id]);
      if (member) throw forbidden('You cannot review a venue you manage.');
    }

    const rating = vInt(body.rating, 'rating', { min: 1, max: 5 });
    const axis = (k: string) => (body[k] == null || body[k] === '' ? null : vInt(body[k], k, { min: 1, max: 5 }));
    const wifi = axis('wifi'), power = axis('power'), quiet = axis('quiet'), welcome = axis('welcome');
    const text = clean(vStr(body.body, 'body', { min: 20, max: 2000 }));
    const title = body.title ? clean(vStr(body.title, 'title', { min: 0, max: 80 })) : null;
    const visited = body.visited_on ? String(body.visited_on).slice(0, 10) : null;
    const spend = body.spend_gbp == null || body.spend_gbp === '' ? null : Number(body.spend_gbp);

    const existing = await db.get<any>('SELECT id FROM reviews WHERE venue_id = ? AND user_id = ?', [venue.id, user.id]);
    let id: string;
    if (existing) {
      id = existing.id;
      await db.run(
        `UPDATE reviews SET rating=?, wifi=?, power=?, quiet=?, welcome=?, title=?, body=?,
                visited_on=?, spend_gbp=?, status='published', updated_at=${nowSql()}
          WHERE id = ?`,
        [rating, wifi, power, quiet, welcome, title, text, visited, spend, id],
      );
    } else {
      id = uid('r_');
      await db.run(
        `INSERT INTO reviews (id, venue_id, user_id, rating, wifi, power, quiet, welcome, title, body, visited_on, spend_gbp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, venue.id, user.id, rating, wifi, power, quiet, welcome, title, text, visited, spend],
      );
      void event(db, 'review_posted', { venue_id: venue.id, user_id: user.id });
    }

    const stats = await db.get<any>('SELECT * FROM v_venue_stats WHERE venue_id = ?', [venue.id]);
    const review = await db.get<any>(
      'SELECT r.*, u.display_name FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.id = ?', [id],
    );
    return c.json({
      review: shapeReview(review),
      score: {
        perch_score: num(stats?.perch_score),
        review_count: Number(stats?.review_count ?? 0),
        avg_rating: num(stats?.avg_rating),
      },
      created: !existing,
    }, existing ? 200 : 201);
  });

  app.delete('/api/v1/reviews/:id', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const r = await db.get<any>('SELECT * FROM reviews WHERE id = ?', [c.req.param('id')]);
    if (!r) throw notFound('That review does not exist.');
    if (r.user_id !== user.id && user.role !== 'admin') throw forbidden('You can only delete your own review.');
    await db.run("UPDATE reviews SET status='removed', updated_at=" + nowSql() + ' WHERE id = ?', [r.id]);
    return c.body(null, 204);
  });

  app.put('/api/v1/venues/:id/saved', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    await db.run('INSERT OR IGNORE INTO saved_venues (user_id, venue_id) VALUES (?, ?)', [user.id, c.req.param('id')]);
    return c.json({ saved: true });
  });

  app.delete('/api/v1/venues/:id/saved', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    await db.run('DELETE FROM saved_venues WHERE user_id = ? AND venue_id = ?', [user.id, c.req.param('id')]);
    return c.json({ saved: false });
  });

  app.get('/api/v1/me/saved', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const lat = Number(c.req.query('lat') ?? DEFAULT_CENTER.lat);
    const lng = Number(c.req.query('lng') ?? DEFAULT_CENTER.lng);
    const rows = await db.all<any>(
      `${VENUE_SELECT} JOIN saved_venues sv ON sv.venue_id = v.id AND sv.user_id = ?
        WHERE v.status = 'published' ORDER BY sv.created_at DESC`,
      [user.id],
    );
    return c.json({ items: rows.map((r) => shapeVenue(r, lat, lng, true)) });
  });

  app.get('/api/v1/me/reviews', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const rows = await db.all<any>(
      `SELECT r.*, u.display_name, v.name AS venue_name, v.slug AS venue_slug
         FROM reviews r LEFT JOIN users u ON u.id=r.user_id JOIN venues v ON v.id=r.venue_id
        WHERE r.user_id = ? AND r.status != 'removed' ORDER BY r.created_at DESC`,
      [user.id],
    );
    return c.json({
      items: rows.map((r) => ({ ...shapeReview(r), venue_name: r.venue_name, venue_slug: r.venue_slug })),
    });
  });

  app.patch('/api/v1/me', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    if (body.display_name) {
      await db.run('UPDATE users SET display_name = ? WHERE id = ?', [clean(vStr(body.display_name, 'display_name', { min: 2, max: 40 })), user.id]);
    }
    const fresh = await db.get('SELECT id, email, display_name, role, created_at FROM users WHERE id = ?', [user.id]);
    return c.json({ user: fresh });
  });

  app.post('/api/v1/reports', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const subjectType = vOneOf(body.subject_type, 'subject_type', ['venue', 'review', 'offer', 'user'] as const);
    const subjectId = vStr(body.subject_id, 'subject_id', { min: 1, max: 64 });
    const reason = vOneOf(body.reason, 'reason', ['spam', 'offensive', 'inaccurate', 'not_free', 'closed', 'unsafe', 'other'] as const);
    const detail = body.detail ? clean(vStr(body.detail, 'detail', { min: 0, max: 500 })) : null;

    if (!limit(`report:${user.id}`, 20, 24 * 3600_000)) throw rateLimited('Too many reports today.');

    const dup = await db.get(
      'SELECT id FROM content_reports WHERE reporter_id = ? AND subject_type = ? AND subject_id = ? AND status = ?',
      [user.id, subjectType, subjectId, 'open'],
    );
    if (dup) return c.json({ reported: true, deduped: true });

    await db.run(
      'INSERT INTO content_reports (id, reporter_id, subject_type, subject_id, reason, detail) VALUES (?, ?, ?, ?, ?, ?)',
      [uid('cr_'), user.id, subjectType, subjectId, reason, detail],
    );

    // Auto-hide heuristic (spec §7.4): 3 open reports on a review hides it.
    if (subjectType === 'review') {
      const cfg = await configMap(db);
      const threshold = Number(cfg.auto_hide_report_threshold ?? 3);
      const count = await db.get<any>(
        "SELECT COUNT(*) n FROM content_reports WHERE subject_type='review' AND subject_id=? AND status='open'",
        [subjectId],
      );
      if (Number(count?.n ?? 0) >= threshold) {
        const before = await db.get<any>('SELECT status FROM reviews WHERE id = ?', [subjectId]);
        if (before && before.status === 'published') {
          await db.run("UPDATE reviews SET status='hidden', hidden_reason=?, updated_at=" + nowSql() + ' WHERE id = ?', [
            `${threshold} reports pending review`, subjectId,
          ]);
          await audit(db, null, 'review.autohide', 'review', subjectId, before, { status: 'hidden' });
        }
      }
    }

    return c.json({ reported: true }, 201);
  });

  app.post('/api/v1/events', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const type = vOneOf(body.type, 'type', ['view', 'directions_click', 'offer_impression', 'offer_click', 'checkin', 'review_posted', 'search'] as const);
    const user = await A.currentUser(db, c.req.header('cookie'));
    await event(db, type, { venue_id: body.venue_id ?? null, user_id: user?.id ?? null, offer_id: body.offer_id ?? null, meta: body.meta });
    return c.body(null, 204);
  });

  // ------------------------------------------------------------- operator ---

  app.get('/api/v1/operator/venues', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    if (user.role !== 'operator' && user.role !== 'admin') throw forbidden('Operator access required.');
    const rows = await db.all<any>(
      `${VENUE_SELECT}
        WHERE v.id IN (SELECT venue_id FROM venue_members WHERE user_id = ?) OR ? = 'admin'
        ORDER BY v.name`,
      [user.id, user.role],
    );
    const venues = rows.map((r) => shapeVenue(r, Number(r.lat), Number(r.lng)));
    const stats = await Promise.all(
      venues.map(async (v) => {
        const views = await db.get<any>(
          "SELECT COUNT(*) n FROM analytics_events WHERE venue_id=? AND type='view' AND created_at > datetime('now','-30 days')", [v.id],
        );
        const checkins = await db.get<any>(
          "SELECT COUNT(*) n FROM availability_reports WHERE venue_id=? AND created_at > datetime('now','-30 days')", [v.id],
        );
        const saves = await db.get<any>('SELECT COUNT(*) n FROM saved_venues WHERE venue_id=?', [v.id]);
        const dirs = await db.get<any>(
          "SELECT COUNT(*) n FROM analytics_events WHERE venue_id=? AND type='directions_click' AND created_at > datetime('now','-30 days')", [v.id],
        );
        return { venue_id: v.id, views: Number(views?.n ?? 0), checkins: Number(checkins?.n ?? 0), saves: Number(saves?.n ?? 0), directions: Number(dirs?.n ?? 0) };
      }),
    );
    return c.json({ venues, stats });
  });

  app.post('/api/v1/operator/venues', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    if (user.role === 'user') {
      await db.run("UPDATE users SET role = 'operator' WHERE id = ? AND role = 'user'", [user.id]);
    }
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;

    // Claim an existing venue
    if (body.claim_venue_id) {
      const venue = await db.get<any>('SELECT id, name FROM venues WHERE id = ?', [String(body.claim_venue_id)]);
      if (!venue) throw notFound('That venue does not exist.');
      const already = await db.get('SELECT 1 AS ok FROM venue_members WHERE venue_id = ? AND user_id = ?', [venue.id, user.id]);
      if (already) throw conflict('You already manage that venue.');
      const pending = await db.get(
        "SELECT 1 AS ok FROM claims WHERE venue_id = ? AND user_id = ? AND status = 'pending'", [venue.id, user.id],
      );
      if (pending) throw conflict('Your claim is already waiting for review.');
      await db.run(
        'INSERT INTO claims (id, venue_id, user_id, evidence) VALUES (?, ?, ?, ?)',
        [uid('c_'), venue.id, user.id, body.evidence ? clean(String(body.evidence)).slice(0, 500) : null],
      );
      return c.json({ claim: { venue_id: venue.id, status: 'pending' } }, 201);
    }

    // Create a new draft listing
    const name = clean(vStr(body.name, 'name', { min: 2, max: 80 }));
    const category = vOneOf(body.category, 'category', ['cafe', 'library', 'coworking', 'hotel_lobby', 'museum', 'community_hall', 'bar', 'other'] as const);
    const address = clean(vStr(body.address_line1, 'address_line1', { min: 3, max: 120 }));
    const city = clean(vStr(body.city ?? 'London', 'city', { min: 2, max: 60 }));
    const postcode = clean(vStr(body.postcode, 'postcode', { min: 3, max: 10 })).toUpperCase();
    const lat = Number(body.lat), lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new ValidationError({ lat: 'Pick a location on the map.' });

    const id = uid('v_');
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}-${id.slice(-4)}`;
    await db.run(
      `INSERT INTO venues (id, slug, name, category, address_line1, city, postcode, lat, lng, geohash,
                           status, created_by, completeness)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [id, slug, name, category, address, city, postcode, lat, lng, geohashEncode(lat, lng), user.id, 0.2],
    );
    await db.run('INSERT INTO venue_members (venue_id, user_id, role, granted_by) VALUES (?, ?, ?, ?)', [id, user.id, 'owner', user.id]);
    await audit(db, user, 'venue.create', 'venue', id, null, { name, status: 'pending' });
    return c.json({ venue: { id, slug, name, status: 'pending' } }, 201);
  });

  app.patch('/api/v1/operator/venues/:id', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const id = c.req.param('id');
    await assertVenueMember(db, user, id);

    const before = await db.get<any>('SELECT * FROM venues WHERE id = ?', [id]);
    if (!before) throw notFound('That venue does not exist.');

    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const allowed = [
      'name', 'category', 'description', 'seat_tip', 'address_line1', 'address_line2', 'city',
      'postcode', 'price_note', 'buy_in_required', 'min_spend_gbp', 'total_seats', 'desk_seats',
      'time_limit_minutes', 'wifi', 'power', 'quiet', 'welcome', 'step_free', 'accessible_toilet',
      'has_toilets', 'opening_hours', 'website', 'phone',
    ];
    const sets: string[] = [];
    const params: Params = [];
    for (const key of allowed) {
      if (!(key in body)) continue;
      let value: any = body[key];
      if (['wifi', 'power', 'quiet', 'welcome'].includes(key)) value = vInt(value, key, { min: 1, max: 5 });
      else if (['buy_in_required', 'step_free', 'accessible_toilet', 'has_toilets'].includes(key)) value = value ? 1 : 0;
      else if (['min_spend_gbp', 'total_seats', 'desk_seats', 'time_limit_minutes'].includes(key)) {
        value = value === null || value === '' ? null : Number(value);
      } else if (key === 'opening_hours') {
        value = typeof value === 'string' ? value : JSON.stringify(value ?? {});
      } else {
        value = value == null ? null : clean(String(value)).slice(0, 2000);
      }
      sets.push(`${key} = ?`);
      params.push(value);
    }
    if (sets.length === 0) throw badRequest('Nothing to update.');

    const merged = { ...before, ...Object.fromEntries(sets.map((s, i) => [s.split(' ')[0], params[i]])) };
    sets.push('completeness = ?', 'updated_at = ' + nowSql());
    params.push(completenessOf(merged));
    params.push(id);

    await db.run(`UPDATE venues SET ${sets.join(', ')} WHERE id = ?`, params);
    await audit(db, user, 'venue.update', 'venue', id, null, Object.fromEntries(sets.map((s) => [s.split(' ')[0], true])));

    const fresh = await db.get<any>(`${VENUE_SELECT} WHERE v.id = ?`, [id]);
    return c.json({ venue: shapeVenue(fresh, Number(fresh.lat), Number(fresh.lng)) });
  });

  app.get('/api/v1/operator/reviews', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const rows = await db.all<any>(
      `SELECT r.*, u.display_name, v.name AS venue_name, v.slug AS venue_slug
         FROM reviews r
         JOIN venues v ON v.id = r.venue_id
         LEFT JOIN users u ON u.id = r.user_id
        WHERE (r.venue_id IN (SELECT venue_id FROM venue_members WHERE user_id = ?) OR ? = 'admin')
          AND r.status != 'removed'
        ORDER BY (r.operator_reply IS NULL) DESC, r.created_at DESC
        LIMIT 100`,
      [user.id, user.role],
    );
    return c.json({
      items: rows.map((r) => ({
        ...shapeReview(r),
        venue_name: r.venue_name,
        venue_slug: r.venue_slug,
      })),
    });
  });

  app.get('/api/v1/operator/offers', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const venueId = c.req.query('venue_id');
    const rows = await db.all<any>(
      `SELECT o.*, v.name AS venue_name, v.slug AS venue_slug
         FROM offers o JOIN venues v ON v.id = o.venue_id
        WHERE v.id IN (SELECT venue_id FROM venue_members WHERE user_id = ?) OR ? = 'admin'
        ${venueId ? 'AND o.venue_id = ?' : ''}
        ORDER BY o.created_at DESC`,
      venueId ? [user.id, user.role, venueId] : [user.id, user.role],
    );
    return c.json({ items: rows.map((o) => ({ ...o, starts_at: toIso(o.starts_at), ends_at: toIso(o.ends_at) })) });
  });

  app.post('/api/v1/operator/offers', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const venueId = vStr(body.venue_id, 'venue_id');
    await assertVenueMember(db, user, venueId);

    const kind = vOneOf(body.kind ?? 'offer', 'kind', ['offer', 'sponsored', 'event'] as const);
    const title = clean(vStr(body.title, 'title', { min: 3, max: 60 }));
    const text = body.body ? clean(vStr(body.body, 'body', { min: 0, max: 200 })) : null;
    const startsAt = body.starts_at ? String(body.starts_at).slice(0, 25) : null;
    const endsAt = body.ends_at ? String(body.ends_at).slice(0, 25) : null;
    if (!startsAt || !endsAt) throw new ValidationError({ starts_at: 'Start and end are required.' });

    // Sponsored placement always needs a human (spec §7.7).
    const status = kind === 'sponsored' ? 'pending_review' : 'active';
    const id = uid('o_');
    await db.run(
      `INSERT INTO offers (id, venue_id, created_by, kind, title, body, cta_label, cta_url, starts_at, ends_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, venueId, user.id, kind, title, text, body.cta_label ?? 'See the venue',
        body.cta_url ?? null, startsAt.replace('T', ' ').replace('Z', ''), endsAt.replace('T', ' ').replace('Z', ''), status],
    );
    await audit(db, user, 'offer.create', 'offer', id, null, { kind, status });
    return c.json({ offer: { id, status } }, 201);
  });

  app.patch('/api/v1/operator/offers/:id', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const offer = await db.get<any>('SELECT * FROM offers WHERE id = ?', [c.req.param('id')]);
    if (!offer) throw notFound('That offer does not exist.');
    await assertVenueMember(db, user, offer.venue_id);

    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const sets: string[] = [];
    const params: Params = [];
    if (body.title) { sets.push('title = ?'); params.push(clean(vStr(body.title, 'title', { min: 3, max: 60 }))); }
    if (body.body !== undefined) { sets.push('body = ?'); params.push(body.body ? clean(String(body.body)).slice(0, 200) : null); }
    if (body.status === 'paused' && offer.status === 'active') { sets.push("status = 'paused'"); }
    if (body.status === 'active' && offer.status === 'paused') { sets.push("status = 'active'"); }
    if (sets.length === 0) throw badRequest('Nothing to update.');
    params.push(offer.id);
    await db.run(`UPDATE offers SET ${sets.join(', ')} WHERE id = ?`, params);
    return c.json({ ok: true });
  });

  app.post('/api/v1/operator/reviews/:id/reply', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const review = await db.get<any>('SELECT * FROM reviews WHERE id = ?', [c.req.param('id')]);
    if (!review) throw notFound('That review does not exist.');
    await assertVenueMember(db, user, review.venue_id);

    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const text = clean(vStr(body.body, 'body', { min: 5, max: 600 }));
    await db.run(
      `UPDATE reviews SET operator_reply = ?, operator_replied_at = ${nowSql()}, operator_replied_by = ? WHERE id = ?`,
      [text, user.id, review.id],
    );
    return c.json({ ok: true, reply: text });
  });

  app.get('/api/v1/operator/analytics', async (c) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    const venueId = c.req.query('venue_id');
    if (venueId) await assertVenueMember(db, user, venueId);
    const range = c.req.query('range') === '30d' ? 30 : 7;
    const filter = venueId ? 'AND venue_id = ?' : '';
    const params: Params = venueId ? [venueId] : [];

    const views = await db.get<any>(
      `SELECT COUNT(*) n FROM analytics_events WHERE type='view' AND created_at > datetime('now','-${range} days') ${filter}`, params);
    const checkins = await db.get<any>(
      `SELECT COUNT(*) n FROM availability_reports WHERE created_at > datetime('now','-${range} days') ${filter}`, params);
    const directions = await db.get<any>(
      `SELECT COUNT(*) n FROM analytics_events WHERE type='directions_click' AND created_at > datetime('now','-${range} days') ${filter}`, params);
    const series = await db.all<any>(
      `SELECT date(created_at) day, COUNT(*) n FROM analytics_events
        WHERE type='view' AND created_at > datetime('now','-${range} days') ${filter}
        GROUP BY date(created_at) ORDER BY day`, params);

    return c.json({
      range,
      views: Number(views?.n ?? 0),
      checkins: Number(checkins?.n ?? 0),
      directions: Number(directions?.n ?? 0),
      series: series.map((s) => ({ day: s.day, views: Number(s.n) })),
    });
  });

  // ---------------------------------------------------------------- admin ---

  const requireAdmin = async (c: Context) => {
    const user = await A.requireUser(db, c.req.header('cookie'));
    if (user.role !== 'admin') throw forbidden('Admin access required.');
    return user;
  };

  app.get('/api/v1/admin/queue', async (c) => {
    await requireAdmin(c);
    const claims = await db.all<any>(
      `SELECT 'claim' AS item_type, c.id AS subject_id, v.name AS title,
              COALESCE(c.evidence,'') AS excerpt, c.created_at AS submitted_at, 0 AS report_count,
              u.email AS actor_email, v.id AS venue_id
         FROM claims c JOIN venues v ON v.id = c.venue_id JOIN users u ON u.id = c.user_id
        WHERE c.status = 'pending'`,
    );
    const items = await db.all<any>('SELECT *, NULL AS actor_email, subject_id AS venue_id FROM v_moderation_queue');
    const all = [...claims, ...items].sort(
      (a, b) => Number(b.report_count) - Number(a.report_count) || String(a.submitted_at).localeCompare(String(b.submitted_at)),
    );
    return c.json({ items: all.map((i) => ({ ...i, submitted_at: toIso(i.submitted_at) })) });
  });

  app.get('/api/v1/admin/venues', async (c) => {
    await requireAdmin(c);
    const status = c.req.query('status');
    const q = c.req.query('q');
    const params: Params = [];
    let sql = 'SELECT * FROM venues WHERE 1=1';
    if (status) { sql += ' AND status = ?'; params.push(status); }
    if (q) { sql += ' AND name LIKE ?'; params.push(`%${q}%`); }
    sql += ' ORDER BY created_at DESC LIMIT 200';
    const rows = await db.all<any>(sql, params);
    return c.json({ items: rows.map((r) => ({ ...r, created_at: toIso(r.created_at), published_at: toIso(r.published_at) })) });
  });

  app.post('/api/v1/admin/venues/:id/transition', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const action = vOneOf(body.action, 'action', ['approve', 'reject', 'suspend', 'reinstate', 'archive'] as const);
    const reason = body.reason ? clean(String(body.reason)).slice(0, 300) : null;

    const venue = await db.get<any>('SELECT * FROM venues WHERE id = ?', [c.req.param('id')]);
    if (!venue) throw notFound('That venue does not exist.');

    const map: Record<string, { status: string; extra?: string }> = {
      approve: { status: 'published' },
      reject: { status: 'rejected' },
      suspend: { status: 'suspended' },
      reinstate: { status: 'published' },
      archive: { status: 'archived' },
    };
    const target = map[action];
    if ((action === 'reject' || action === 'suspend') && !reason) {
      throw new ValidationError({ reason: 'A reason is required.' });
    }

    await db.run(
      `UPDATE venues SET status = ?, updated_at = ${nowSql()},
         rejection_reason = CASE WHEN ? = 'reject' THEN ? ELSE rejection_reason END,
         suspend_reason   = CASE WHEN ? = 'suspend' THEN ? ELSE suspend_reason END,
         published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ${nowSql()} ELSE published_at END
       WHERE id = ?`,
      [target.status, action, reason, action, reason, target.status, venue.id],
    );
    await audit(db, admin, `venue.${action}`, 'venue', venue.id, { status: venue.status }, { status: target.status, reason });
    return c.json({ ok: true, status: target.status });
  });

  app.post('/api/v1/admin/venues/:id/verify', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const verified = body.verified === false ? 0 : 1;
    await db.run(
      `UPDATE venues SET verified = ?, verified_at = ${verified ? nowSql() : 'NULL'}, verified_by = ?, updated_at = ${nowSql()} WHERE id = ?`,
      [verified, verified ? admin.id : null, c.req.param('id')],
    );
    await audit(db, admin, 'venue.verify', 'venue', c.req.param('id'), null, { verified });
    return c.json({ ok: true, verified });
  });

  app.post('/api/v1/admin/reviews/:id/transition', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const action = vOneOf(body.action, 'action', ['hide', 'restore', 'delete'] as const);
    const reason = body.reason ? clean(String(body.reason)).slice(0, 300) : null;
    if (action !== 'restore' && !reason) throw new ValidationError({ reason: 'A reason is required.' });

    const review = await db.get<any>('SELECT * FROM reviews WHERE id = ?', [c.req.param('id')]);
    if (!review) throw notFound('That review does not exist.');

    const status = action === 'restore' ? 'published' : action === 'hide' ? 'hidden' : 'removed';
    await db.run(
      `UPDATE reviews SET status = ?, hidden_reason = ?, updated_at = ${nowSql()} WHERE id = ?`,
      [status, action === 'restore' ? null : reason, review.id],
    );
    await db.run("UPDATE content_reports SET status='actioned', resolved_by=?, resolved_at=datetime('now'), resolution=? WHERE subject_type='review' AND subject_id=? AND status='open'",
      [admin.id, action, review.id]);
    await audit(db, admin, `review.${action}`, 'review', review.id, { status: review.status }, { status, reason });
    return c.json({ ok: true, status });
  });

  app.get('/api/v1/admin/reviews', async (c) => {
    await requireAdmin(c);
    const status = c.req.query('status');
    const params: Params = [];
    let sql = `SELECT r.*, u.display_name, u.email, v.name AS venue_name,
                      (SELECT COUNT(*) FROM content_reports cr WHERE cr.subject_type='review' AND cr.subject_id=r.id AND cr.status='open') AS report_count
                 FROM reviews r LEFT JOIN users u ON u.id=r.user_id JOIN venues v ON v.id=r.venue_id WHERE 1=1`;
    if (status) { sql += ' AND r.status = ?'; params.push(status); }
    sql += ' ORDER BY report_count DESC, r.created_at DESC LIMIT 200';
    const rows = await db.all<any>(sql, params);
    return c.json({ items: rows.map((r) => ({ ...shapeReview(r), email: r.email, venue_name: r.venue_name, report_count: Number(r.report_count) })) });
  });

  app.get('/api/v1/admin/offers', async (c) => {
    await requireAdmin(c);
    const rows = await db.all<any>(
      `SELECT o.*, v.name AS venue_name, v.slug AS venue_slug FROM offers o JOIN venues v ON v.id=o.venue_id
        ORDER BY CASE o.status WHEN 'pending_review' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, o.created_at DESC LIMIT 200`,
    );
    return c.json({ items: rows.map((o) => ({ ...o, starts_at: toIso(o.starts_at), ends_at: toIso(o.ends_at) })) });
  });

  app.post('/api/v1/admin/offers/:id/transition', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const action = vOneOf(body.action, 'action', ['approve', 'reject', 'pause', 'resume'] as const);
    const reason = body.reason ? clean(String(body.reason)).slice(0, 300) : null;
    const status = { approve: 'active', reject: 'rejected', pause: 'paused', resume: 'active' }[action];
    const offer = await db.get<any>('SELECT * FROM offers WHERE id = ?', [c.req.param('id')]);
    if (!offer) throw notFound('That offer does not exist.');
    await db.run(
      `UPDATE offers SET status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`,
      [status, action === 'reject' ? reason : null, admin.id, offer.id],
    );
    await audit(db, admin, `offer.${action}`, 'offer', offer.id, { status: offer.status }, { status, reason });
    return c.json({ ok: true, status });
  });

  app.post('/api/v1/admin/claims/:id/transition', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const action = vOneOf(body.action, 'action', ['approve', 'reject'] as const);
    const reason = body.reason ? clean(String(body.reason)).slice(0, 300) : null;

    const claim = await db.get<any>('SELECT * FROM claims WHERE id = ?', [c.req.param('id')]);
    if (!claim) throw notFound('That claim does not exist.');

    if (action === 'approve') {
      const owner = await db.get("SELECT 1 AS ok FROM venue_members WHERE venue_id = ? AND role = 'owner'", [claim.venue_id]);
      await db.run(
        'INSERT OR REPLACE INTO venue_members (venue_id, user_id, role, granted_by) VALUES (?, ?, ?, ?)',
        [claim.venue_id, claim.user_id, owner ? 'manager' : 'owner', admin.id],
      );
      await db.run("UPDATE users SET role = 'operator' WHERE id = ? AND role = 'user'", [claim.user_id]);
    }
    await db.run(
      "UPDATE claims SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?",
      [action === 'approve' ? 'approved' : 'rejected', reason, admin.id, claim.id],
    );
    await audit(db, admin, `claim.${action}`, 'claim', claim.id, null, { reason });
    return c.json({ ok: true, status: action });
  });

  app.get('/api/v1/admin/users', async (c) => {
    await requireAdmin(c);
    const q = c.req.query('q');
    const params: Params = [];
    let sql = `SELECT u.id, u.email, u.display_name, u.role, u.status, u.created_at,
                      (SELECT COUNT(*) FROM reviews r WHERE r.user_id=u.id) AS review_count
                 FROM users u WHERE 1=1`;
    if (q) { sql += ' AND (u.email LIKE ? OR u.display_name LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
    sql += ' ORDER BY u.created_at DESC LIMIT 200';
    return c.json({ items: await db.all<any>(sql, params) });
  });

  app.patch('/api/v1/admin/users/:id', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const id = c.req.param('id');
    if (id === admin.id && body.role && body.role !== 'admin') {
      throw badRequest('You cannot remove your own admin role.');
    }
    const sets: string[] = [];
    const params: Params = [];
    if (body.role) { sets.push('role = ?'); params.push(vOneOf(body.role, 'role', ['user', 'operator', 'admin'] as const)); }
    if (body.status) { sets.push('status = ?'); params.push(vOneOf(body.status, 'status', ['active', 'suspended'] as const)); }
    if (sets.length === 0) throw badRequest('Nothing to update.');
    params.push(id);
    await db.run(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
    await audit(db, admin, 'user.update', 'user', id, null, body);
    return c.json({ ok: true });
  });

  app.get('/api/v1/admin/config', async (c) => {
    await requireAdmin(c);
    const rows = await db.all<any>('SELECT key, value, type, updated_at FROM app_config ORDER BY key');
    return c.json({ items: rows });
  });

  app.put('/api/v1/admin/config', async (c) => {
    const admin = await requireAdmin(c);
    const body = (await c.req.json().catch(() => ({}))) as JSONBody;
    const entries = Object.entries(body).filter(([k]) => !['__proto__', 'constructor', 'prototype'].includes(k));
    const known = await db.all<any>('SELECT key FROM app_config');
    const knownKeys = new Set(known.map((k) => k.key));
    for (const [key, value] of entries) {
      if (!knownKeys.has(key)) throw badRequest(`Unknown config key: ${key}`);
      await db.run(
        `UPDATE app_config SET value = ?, updated_at = ${nowSql()}, updated_by = ? WHERE key = ?`,
        [String(value), admin.id, key],
      );
    }
    await audit(db, admin, 'config.update', 'config', 'app', null, body);
    return c.json({ ok: true });
  });

  app.get('/api/v1/admin/metrics', async (c) => {
    await requireAdmin(c);
    const row = await db.get<any>(`
      SELECT
        (SELECT COUNT(*) FROM venues WHERE status='published') AS published_venues,
        (SELECT COUNT(*) FROM venues WHERE status='pending')   AS pending_venues,
        (SELECT COUNT(*) FROM users WHERE status='active')     AS users,
        (SELECT COUNT(*) FROM availability_reports WHERE created_at > datetime('now','-24 hours')) AS checkins_24h,
        (SELECT COUNT(*) FROM reviews WHERE created_at > datetime('now','-7 days')) AS reviews_7d,
        (SELECT COUNT(*) FROM content_reports WHERE status='open') AS open_reports,
        (SELECT COUNT(*) FROM saved_venues) AS saves,
        (SELECT COUNT(*) FROM offers WHERE status='active') AS active_offers
    `);
    const searches = await db.all<any>(
      "SELECT meta, COUNT(*) n FROM analytics_events WHERE type='search' AND created_at > datetime('now','-7 days') GROUP BY meta ORDER BY n DESC LIMIT 5",
    );
    return c.json({ metrics: row, recent_searches: searches });
  });

  app.get('/api/v1/admin/audit', async (c) => {
    await requireAdmin(c);
    const rows = await db.all<any>(
      'SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 100',
    );
    return c.json({ items: rows.map((r) => ({ ...r, created_at: toIso(r.created_at) })) });
  });

  app.all('/api/*', (c) => c.json({ error: { code: 'NOT_FOUND', message: 'No such endpoint.' } }, 404));

  return app;
}
