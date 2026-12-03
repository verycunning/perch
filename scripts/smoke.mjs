// End-to-end API smoke test. Run against a live server:
//   node scripts/smoke.mjs            (expects http://localhost:8791)
//   BASE=http://localhost:5173 node scripts/smoke.mjs
const BASE = process.env.BASE ?? 'http://localhost:8791';

let pass = 0;
let fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`);
  }
};

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  const text = await res.text();
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  const setCookie = res.headers.get('set-cookie') ?? '';
  const sessionCookie = setCookie ? setCookie.split(';')[0] : cookie;
  return { status: res.status, json, cookie: sessionCookie };
}

async function login(email) {
  const r = await api('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password: 'perchdemo123' },
  });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.cookie;
}

const section = (name) => console.log(`\n${name}`);

// ---------------------------------------------------------------------------

section('public discovery');
const search = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&limit=20');
ok(search.status === 200, 'GET /venues returns 200');
ok(search.json.items?.length >= 8, `returns venues (${search.json.items?.length})`);
ok(search.json.items.every((v) => v.distance_m <= 3000), 'every result is inside the radius');
ok(search.json.items.some((v) => v.live.state === 'seats_free'), 'live status is populated');
ok(search.json.items.some((v) => v.perch_score === null), 'venues under 3 reviews have no score');
ok(search.json.items.some((v) => v.perch_score > 0), 'venues with 3+ reviews have a score');

const nearest = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&sort=nearest');
const dists = nearest.json.items.map((v) => v.distance_m);
ok(dists.every((d, i) => i === 0 || d >= dists[i - 1]), 'sort=nearest is ascending by distance');

const quiet = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&quiet=5&power=4');
ok(quiet.json.items.every((v) => v.quiet >= 5 || v.review_count > 0), 'quiet filter applied');
ok(quiet.json.total <= search.json.total, 'filtering reduces the result count');

const freeOnly = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&free=1');
ok(freeOnly.json.items.every((v) => v.buy_in_required === 0), 'free=1 excludes venues that need a purchase');

const detail = await api('/api/v1/venues/british-library-cafe');
ok(detail.status === 200, 'GET /venues/:slug returns 200');
ok(detail.json.venue.name === 'British Library Café', 'detail has the right venue');
ok(detail.json.venue.perch_score === 95, `perch score is 95 (got ${detail.json.venue.perch_score})`);
ok(detail.json.reviews_preview.length === 3, 'preview returns 3 reviews');
ok(detail.json.venue.hours_known === true, 'opening hours parsed');

const missing = await api('/api/v1/venues/does-not-exist');
ok(missing.status === 404, 'unknown venue → 404 with JSON envelope');
ok(missing.json.error?.code === 'NOT_FOUND', 'error envelope has a code');

const availability = await api('/api/v1/venues/british-library-cafe/availability');
ok(availability.json.live.confidence === 'high', 'fresh check-ins yield high confidence');

section('auth + authorisation');
const maya = await login('maya@perch.demo');
ok(!!maya, 'login sets a session cookie');
const me = await api('/api/v1/auth/me', { cookie: maya });
ok(me.json.user?.email === 'maya@perch.demo', 'session resolves to the user');
ok(me.json.user.role === 'user', 'maya is a plain user');

const anon = await api('/api/v1/me/saved');
ok(anon.status === 401, 'anonymous write/list access → 401');

const badLogin = await api('/api/v1/auth/login', { method: 'POST', body: { email: 'maya@perch.demo', password: 'wrong' } });
ok(badLogin.status === 401, 'wrong password → 401');
ok(/incorrect/.test(badLogin.json.error.message), 'login error does not leak whether the email exists');

const tom = await login('tom@perch.demo');
const sam = await login('sam@perch.demo');

const userOnOperator = await api('/api/v1/operator/venues', { cookie: maya });
ok(userOnOperator.status === 403, 'plain user cannot reach the operator API');
const operatorOnAdmin = await api('/api/v1/admin/metrics', { cookie: tom });
ok(operatorOnAdmin.status === 403, 'operator cannot reach the admin API');

section('check-in flow');
const venueForCheckin = search.json.items.find((v) => v.id === 'v_barbican') ?? search.json.items[0];
const c1 = await api(`/api/v1/venues/${venueForCheckin.id}/checkins`, {
  method: 'POST', cookie: maya, body: { state: 'seats_free', note: 'test from smoke' },
});
ok(c1.status === 201, 'check-in accepted (201)');
ok(c1.json.live.state === 'seats_free', 'response carries the new live state');
const c2 = await api(`/api/v1/venues/${venueForCheckin.id}/checkins`, {
  method: 'POST', cookie: maya, body: { state: 'no_seats' },
});
ok(c2.status === 429, 'second check-in within the cooldown → 429');
ok(c2.json.error.fields?.venue_id, '429 explains when the next report is allowed');

const c3 = await api(`/api/v1/venues/${venueForCheckin.id}/checkins`, {
  method: 'POST', cookie: maya, body: { state: 'no_seats', idempotency_key: 'smoke-key-1' },
});
ok(c3.status === 201 || c3.status === 200, 'idempotency key bypasses the cooldown for a replay');

const badState = await api(`/api/v1/venues/${venueForCheckin.id}/checkins`, {
  method: 'POST', cookie: tom, body: { state: 'busy-ish' },
});
ok(badState.status === 422, 'invalid state → 422');
ok(badState.json.error.fields?.state, '422 lists the offending field');

section('reviews');
const newReview = await api('/api/v1/venues/v_barbican/reviews', {
  method: 'PUT', cookie: maya,
  body: { rating: 5, wifi: 4, power: 3, quiet: 4, welcome: 5, body: 'Worked here for two hours without any trouble at all.' },
});
ok(newReview.status === 201, 'first review → 201');
const edited = await api('/api/v1/venues/v_barbican/reviews', {
  method: 'PUT', cookie: maya,
  body: { rating: 4, wifi: 4, power: 3, quiet: 4, welcome: 5, body: 'Updated after a second visit, still good but busier.' },
});
ok(edited.status === 200, 'same user re-submitting edits instead of duplicating (200)');
ok(edited.json.created === false, 'response flags it as an edit');

const shortBody = await api('/api/v1/venues/v_bl/reviews', {
  method: 'PUT', cookie: maya, body: { rating: 5, body: 'too short' },
});
ok(shortBody.status === 422, 'review body under 20 chars → 422');

const selfReview = await api('/api/v1/venues/v_bloomsbury/reviews', {
  method: 'PUT', cookie: tom,
  body: { rating: 5, body: 'My own cafe is the best cafe in the whole world.' },
});
ok(selfReview.status === 403, 'venue staff cannot review their own venue');

section('saved venues');
await api('/api/v1/venues/v_ozone/saved', { method: 'PUT', cookie: maya });
const saved = await api('/api/v1/me/saved', { cookie: maya });
ok(saved.json.items.some((v) => v.id === 'v_ozone'), 'saving a venue shows it in /me/saved');
await api('/api/v1/venues/v_ozone/saved', { method: 'DELETE', cookie: maya });
const saved2 = await api('/api/v1/me/saved', { cookie: maya });
ok(!saved2.json.items.some((v) => v.id === 'v_ozone'), 'unsaving removes it');

section('reporting + auto-hide');
const report1 = await api('/api/v1/reports', {
  method: 'POST', cookie: maya, body: { subject_type: 'review', subject_id: 'r13', reason: 'spam' },
});
ok(report1.status === 201, 'report accepted');
const report2 = await api('/api/v1/reports', {
  method: 'POST', cookie: maya, body: { subject_type: 'review', subject_id: 'r13', reason: 'spam' },
});
ok(report2.json.deduped === true, 'same user reporting twice is deduplicated');

section('operator console');
const ops = await api('/api/v1/operator/venues', { cookie: tom });
ok(ops.status === 200, 'operator sees their venues');
ok(ops.json.venues.length >= 2, `tom manages multiple venues (${ops.json.venues.length})`);
ok(ops.json.stats.length === ops.json.venues.length, 'each venue has stats');

const patch = await api('/api/v1/operator/venues/v_bloomsbury', {
  method: 'PATCH', cookie: tom, body: { welcome: 5, time_limit_minutes: 120, buy_in_required: true, min_spend_gbp: 3.5 },
});
ok(patch.status === 200, 'operator can edit desk facts');
ok(patch.json.venue.welcome === 5, 'edit is persisted');

const notMine = await api('/api/v1/operator/venues/v_wellcome', {
  method: 'PATCH', cookie: tom, body: { welcome: 1 },
});
ok(notMine.status === 403, 'operator cannot edit a venue they do not manage');

const sponsored = await api('/api/v1/operator/offers', {
  method: 'POST', cookie: tom,
  body: {
    venue_id: 'v_bloomsbury', kind: 'sponsored', title: 'Afternoon desk deal',
    body: 'Filter coffee for a pound after 2pm.', starts_at: '2026-12-01T09:00:00Z', ends_at: '2026-12-31T18:00:00Z',
  },
});
ok(sponsored.status === 201, 'operator can request a sponsored slot');
ok(sponsored.json.offer.status === 'pending_review', 'sponsored offers cannot self-activate');

const reply = await api('/api/v1/operator/reviews/r8/reply', {
  method: 'POST', cookie: tom, body: { body: 'Thanks Maya — glad the window bar worked out.' },
});
ok(reply.status === 200, 'operator can reply to a review');

const analytics = await api('/api/v1/operator/analytics?venue_id=v_bloomsbury', { cookie: tom });
ok(analytics.status === 200 && typeof analytics.json.views === 'number', 'operator analytics returns counts');

section('admin console');
const queue = await api('/api/v1/admin/queue', { cookie: sam });
ok(queue.status === 200, 'admin queue loads');
const types = new Set(queue.json.items.map((i) => i.item_type));
ok(types.has('claim'), 'queue contains a pending claim');
ok(types.has('review'), 'queue contains a flagged review');
ok(types.has('offer'), 'queue contains a pending sponsored offer');
ok(types.has('venue'), 'queue contains a pending venue');

const claim = queue.json.items.find((i) => i.item_type === 'claim');
const approveClaim = await api(`/api/v1/admin/claims/${claim.subject_id}/transition`, {
  method: 'POST', cookie: sam, body: { action: 'approve' },
});
ok(approveClaim.status === 200, 'admin can approve a claim');
const opsAfter = await api('/api/v1/operator/venues', { cookie: tom });
ok(opsAfter.json.venues.some((v) => v.slug === 'st-pancras-hotel-lobby'), 'approved claim grants venue access');

const pendingOffer = queue.json.items.find((i) => i.item_type === 'offer');
const approveOffer = await api(`/api/v1/admin/offers/${pendingOffer.subject_id}/transition`, {
  method: 'POST', cookie: sam, body: { action: 'approve' },
});
ok(approveOffer.status === 200, 'admin can approve a sponsored offer');

const hideNoReason = await api('/api/v1/admin/reviews/r14/transition', {
  method: 'POST', cookie: sam, body: { action: 'hide' },
});
ok(hideNoReason.status === 422, 'hiding content requires a reason');

const hide = await api('/api/v1/admin/reviews/r14/transition', {
  method: 'POST', cookie: sam, body: { action: 'hide', reason: 'personal attack, not a venue review' },
});
ok(hide.status === 200, 'admin can hide a review with a reason');

const publish = await api('/api/v1/admin/venues/v_hotel/transition', {
  method: 'POST', cookie: sam, body: { action: 'approve' },
});
ok(publish.status === 200, 'admin can publish a pending venue');
const nowVisible = await api('/api/v1/venues/bloomsbury-hotel-lounge');
ok(nowVisible.status === 200, 'published venue is now publicly reachable');

const metrics = await api('/api/v1/admin/metrics', { cookie: sam });
ok(metrics.json.metrics.published_venues >= 10, 'metrics count published venues');

const audit = await api('/api/v1/admin/audit', { cookie: sam });
ok(audit.json.items.length > 0, 'privileged actions are audit-logged');
ok(audit.json.items.some((i) => i.action === 'claim.approve'), 'claim approval appears in the audit log');

section('advertising ethics');
// Deterministic setup: a sponsored venue that is always open (24h) and therefore
// always eligible, so this does not depend on the time of day.
const sp = await api('/api/v1/operator/offers', {
  method: 'POST', cookie: sam,
  body: {
    venue_id: 'v_pancras', kind: 'sponsored', title: '24-hour lounge',
    body: 'Open round the clock, no need to be a guest.',
    starts_at: '2026-12-01T00:00:00Z', ends_at: '2027-01-01T00:00:00Z',
  },
});
ok(sp.status === 201, 'admin can create a sponsored offer');
await api(`/api/v1/admin/offers/${sp.json.offer.id}/transition`, {
  method: 'POST', cookie: sam, body: { action: 'approve' },
});

const cfgOff = await api('/api/v1/admin/config', { method: 'PUT', cookie: sam, body: { ads_enabled: 'false' } });
ok(cfgOff.status === 200, 'admin can toggle the ad kill switch');
const withAdsOff = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&limit=20');
ok(withAdsOff.json.sponsored_slot === null, 'no sponsored slot when ads are disabled');
ok(!withAdsOff.json.items.some((v) => v.sponsored), 'no item is labelled sponsored');

await api('/api/v1/admin/config', { method: 'PUT', cookie: sam, body: { ads_enabled: 'true' } });
const withAdsOn = await api('/api/v1/venues?lat=51.5246&lng=-0.134&radius=3000&limit=20');
ok(withAdsOn.json.sponsored_slot === 2, `sponsored slot is injected at index 2, never first (got ${withAdsOn.json.sponsored_slot})`);
ok(withAdsOn.json.items[2]?.sponsored === true, 'the item in the sponsored slot is labelled');
ok(withAdsOn.json.items.filter((v) => v.sponsored).length <= 1, 'at most one sponsored result per page');
ok(withAdsOn.json.items[0].sponsored !== true, 'the first result is never an ad');

// Rule 4 of the ad policy: money cannot promote a venue that has no seats or is shut.
const barbican = withAdsOn.json.items.find((v) => v.id === 'v_barbican');
if (barbican) {
  ok(barbican.sponsored !== true, 'a sponsored venue with no free seats is not promoted');
}

const unknownKey = await api('/api/v1/admin/config', { method: 'PUT', cookie: sam, body: { not_a_key: 'x' } });
ok(unknownKey.status === 422, 'unknown config keys are rejected');

section('csrf');
const csrf = await fetch(BASE + '/api/v1/auth/logout', {
  method: 'POST', headers: { origin: 'https://evil.example', cookie: maya },
});
ok(csrf.status === 403, 'cross-origin mutation is rejected');

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
