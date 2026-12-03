// Domain logic: geo, opening hours, live-status derivation, ranking.
// Pure functions — unit-testable, no DB, no clock access beyond an injected `now`.
import type { Live, LiveState } from '../shared/types.ts';

// ---------------------------------------------------------------- geometry --

export function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.asin(Math.sqrt(s)));
}

/** Bounding box for a radius, so the SQL can use an index range scan. */
export function bbox(lat: number, lng: number, radiusM: number) {
  const dLat = (radiusM / 111320) * 1.05;
  const dLng = (radiusM / (111320 * Math.cos((lat * Math.PI) / 180))) * 1.05;
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

const GEOHASH_B32 = '0123456789bcdef5ghjkmnpqrstuvwxyz';

export function geohashEncode(lat: number, lng: number, precision = 7): string {
  let minLat = -90, maxLat = 90, minLng = -180, maxLng = 180;
  let even = true, bit = 0, ch = 0, out = '';
  while (out.length < precision) {
    if (even) {
      const mid = (minLng + maxLng) / 2;
      if (lng >= mid) { ch = (ch << 1) | 1; minLng = mid; } else { ch <<= 1; maxLng = mid; }
    } else {
      const mid = (minLat + maxLat) / 2;
      if (lat >= mid) { ch = (ch << 1) | 1; minLat = mid; } else { ch <<= 1; maxLat = mid; }
    }
    even = !even;
    if (++bit === 5) { out += GEOHASH_B32[ch]; bit = 0; ch = 0; }
  }
  return out;
}

// ----------------------------------------------------------- opening hours --

export type Hours = Record<string, [string, string][]>;

export function parseHours(raw: string | null | undefined): Hours {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? (v as Hours) : {};
  } catch {
    return {};
  }
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Current weekday + HH:mm in a timezone, without any date library. */
export function nowInZone(tz: string, now = new Date()): { weekday: string; hhmm: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const idx = DAY_LABELS.indexOf(get('weekday'));
  return {
    weekday: DAY_KEYS[idx >= 0 ? idx : 1],
    hhmm: `${get('hour').padStart(2, '0')}:${get('minute').padStart(2, '0')}`,
  };
}

export function openState(hours: Hours, tz = 'Europe/London', now = new Date()) {
  const keys = Object.keys(hours);
  if (keys.length === 0) return { open: true, known: false, closes_at: null as string | null };

  const { weekday, hhmm } = nowInZone(tz, now);
  const ranges = hours[weekday] ?? [];
  for (const [open, close] of ranges) {
    const overnight = close <= open;
    const isOpen = overnight ? hhmm >= open || hhmm < close : hhmm >= open && hhmm < close;
    if (isOpen) return { open: true, known: true, closes_at: close === '23:59' ? null : close };
  }
  return { open: false, known: true, closes_at: null as string | null };
}

// -------------------------------------------------------------------- live --

export const DECAY_MINUTES = 90;

/**
 * Spec §7.3. The view already gives us the latest report inside the window;
 * this adds confidence and the null state.
 */
export function deriveLive(row: any | null): Live {
  if (!row) {
    return { state: 'unknown', age_min: null, report_count: 0, count_30: 0, confidence: 'none', source: null };
  }
  const count30 = Number(row.count_30 ?? 0);
  const confidence = count30 >= 2 ? 'high' : count30 === 1 ? 'medium' : 'low';
  return {
    state: (row.state ?? 'unknown') as LiveState,
    age_min: row.age_min == null ? null : Number(row.age_min),
    report_count: Number(row.report_count ?? 0),
    count_30: count30,
    confidence,
    source: row.source ?? 'user',
  };
}

// ------------------------------------------------------------------ ranking --

const LIVENESS: Record<string, number> = {
  seats_free: 1.0,
  filling_up: 0.6,
  no_seats: 0.15,
  unknown: 0.45,
};

/**
 * Spec §7.8. 0..1-ish, higher is better.
 * Deliberately excludes money: sponsors are injected after sorting, never here.
 */
export function rankScore(v: {
  avg_rating: number | null;
  review_count: number;
  live: Live;
  distance_m: number;
  open_now: boolean;
  completeness: number;
}): number {
  const n = v.review_count || 0;
  const avg = v.avg_rating ?? 4.0;
  // Bayesian: a single 5★ should not outrank a 4.6★ with 40 reviews.
  const quality = (avg * n + 4.0 * 5) / (n + 5) / 5;

  const proximity = 1 - Math.min(v.distance_m / 5000, 1);

  const base = LIVENESS[v.live.state] ?? 0.45;
  const recency =
    v.live.age_min == null ? 0.45 : Math.max(0.2, 1 - v.live.age_min / DECAY_MINUTES);
  const liveness = base * recency;

  const openness = v.open_now ? 1 : 0.35;
  const completeness = Math.max(0, Math.min(1, v.completeness || 0));

  const score =
    0.4 * quality + 0.3 * proximity + 0.15 * liveness + 0.1 * openness + 0.05 * completeness;

  // A shut venue cannot answer "should I walk there?", so it must never outrank
  // an equivalent open one. The openness weight alone is too small to guarantee
  // that, hence an explicit gate.
  return v.open_now ? score : score * 0.55;
}

/** 0..100, null below 3 reviews (spec §7.2). Mirrors the SQL view. */
export function perchScore(axisMeans: (number | null)[], reviewCount: number): number | null {
  if (reviewCount < 3) return null;
  const vals = axisMeans.filter((v): v is number => typeof v === 'number');
  if (vals.length === 0) return null;
  return Math.round((20 * vals.reduce((a, b) => a + b, 0)) / 4);
}

export function completenessOf(v: Record<string, any>): number {
  const fields = [
    'description', 'seat_tip', 'photo_key', 'price_note', 'total_seats', 'desk_seats',
    'min_spend_gbp', 'time_limit_minutes', 'website',
  ];
  const bools = ['step_free', 'accessible_toilet'];
  let filled = 0;
  for (const f of fields) if (v[f] !== null && v[f] !== undefined && v[f] !== '') filled++;
  for (const b of bools) if (Number(v[b]) === 1) filled++;
  const hours = parseHours(v.opening_hours);
  if (Object.keys(hours).length > 0) filled++;
  return Math.min(1, filled / (fields.length + bools.length + 1));
}

// ------------------------------------------------------------------ format --

/** "2026-12-03 19:04:11.000" -> "2026-12-03T19:04:11.000Z" (API boundary only). */
export function toIso(ts: string | null | undefined): string | null {
  if (!ts) return null;
  return ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
}
