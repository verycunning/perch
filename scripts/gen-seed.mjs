// Generates db/seed-demo.sql — a richer demo dataset layered on top of the
// hand-written db/seed.sql.
//
// Why generated: ~30 extra venues × ~5 reviews each is hundreds of rows, and the
// interesting part is the *distribution* (rating spread, report recency, 30-day
// analytics), not hand-typed rows. Deterministic: same seed → same file.
//
//   npm run seed:gen
//
// Invariants the test suites depend on (do not break these):
//   • v_bl keeps exactly its 3 base reviews  → Perch Score stays 95
//   • u_maya gets no check-ins or reviews here → the demo check-in is never rate-limited
//   • exactly one *pending* claim (c1, in the base seed) → claim approval test is unambiguous
import { writeFileSync } from 'node:fs';
import { pbkdf2Sync } from 'node:crypto';

// ---------------------------------------------------------------------------
// deterministic randomness
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261203);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = (p) => rnd() < p;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

const q = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

// ---------------------------------------------------------------------------
// geohash (7 chars ≈ 153 m)
// ---------------------------------------------------------------------------
const B32 = '0123456789bcdef5ghjkmnpqrstuvwxyz';
function geohash(lat, lng, precision = 7) {
  let minLat = -90, maxLat = 90, minLng = -180, maxLng = 180, even = true, bit = 0, ch = 0, out = '';
  while (out.length < precision) {
    if (even) {
      const mid = (minLng + maxLng) / 2;
      if (lng >= mid) { ch = (ch << 1) | 1; minLng = mid; } else { ch <<= 1; maxLng = mid; }
    } else {
      const mid = (minLat + maxLat) / 2;
      if (lat >= mid) { ch = (ch << 1) | 1; minLat = mid; } else { ch <<= 1; maxLat = mid; }
    }
    even = !even;
    if (++bit === 5) { out += B32[ch]; bit = 0; ch = 0; }
  }
  return out;
}

// ---------------------------------------------------------------------------
// opening hours profiles  (keys match the app's DAY_KEYS)
// ---------------------------------------------------------------------------
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HOURS = {
  cafe:     { week: ['07:30', '17:00'], sat: ['08:30', '17:00'], sun: ['09:30', '16:00'] },
  cafeLate: { week: ['07:30', '23:00'], sat: ['08:30', '23:00'], sun: ['09:30', '22:00'] },
  library:  { week: ['09:00', '20:00'], sat: ['10:00', '17:00'], sun: null },
  museum:   { week: ['10:00', '18:00'], sat: ['10:00', '18:00'], sun: ['10:00', '18:00'] },
  allDay:   { week: ['00:00', '23:59'], sat: ['00:00', '23:59'], sun: ['00:00', '23:59'] },
  office:   { week: ['08:00', '18:00'], sat: null, sun: null },
  evening:  { week: ['11:00', '23:59'], sat: ['11:00', '23:59'], sun: ['12:00', '22:30'] },
};

function hoursJson(profile) {
  const p = HOURS[profile];
  const out = {};
  for (const day of DAYS) {
    const range = day === 'sat' ? p.sat : day === 'sun' ? p.sun : p.week;
    out[day] = range ? [range] : [];
  }
  return JSON.stringify(out);
}

// Mirror of src/server/domain.ts openState(), used only to keep generated
// reports consistent with the venue's hours at generation time.
function isOpenNow(profile, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t) => parts.find((x) => x.type === t)?.value ?? '';
  const idx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const day = DAYS[(idx + 6) % 7];
  const hhmm = `${get('hour').padStart(2, '0')}:${get('minute').padStart(2, '0')}`;
  const ranges = JSON.parse(hoursJson(profile))[day] ?? [];
  for (const [o, c] of ranges) {
    const overnight = c <= o;
    if (overnight ? hhmm >= o || hhmm < c : hhmm >= o && hhmm < c) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------
const PASSWORD = 'perchdemo123';
function hashFor(id) {
  // Deterministic salt so regenerating the seed is reproducible.
  const salt = Buffer.from(pbkdf2Sync(`perch-demo:${id}`, 'perch', 1000, 16, 'sha256'));
  const hash = pbkdf2Sync(PASSWORD, salt, 210000, 32, 'sha256');
  return `pbkdf2$210000$${salt.toString('base64')}$${hash.toString('base64')}`;
}

const NEW_USERS = [
  ['u_ada', 'Ada Whitmore', 'ada@perch.demo', 'user'],
  ['u_ben', 'Ben Osei', 'ben@perch.demo', 'user'],
  ['u_chloe', 'Chloé Martin', 'chloe@perch.demo', 'user'],
  ['u_dev', 'Dev Patel', 'dev@perch.demo', 'user'],
  ['u_elif', 'Elif Demir', 'elif@perch.demo', 'user'],
  ['u_finn', 'Finn Reilly', 'finn@perch.demo', 'user'],
  ['u_grace', 'Grace Adebayo', 'grace@perch.demo', 'user'],
  ['u_hugo', 'Hugo Lindqvist', 'hugo@perch.demo', 'user'],
  ['u_ines', 'Inês Costa', 'ines@perch.demo', 'user'],
  ['u_jamal', 'Jamal Rahman', 'jamal@perch.demo', 'user'],
  ['u_keira', 'Keira Nolan', 'keira@perch.demo', 'user'],
  ['u_liam', 'Liam Foster', 'liam@perch.demo', 'user'],
  ['u_mira', 'Mira Haddad', 'mira@perch.demo', 'user'],
  ['u_noor', 'Noor Shah', 'noor@perch.demo', 'user'],
  ['u_oscar', 'Oscar Lindgren', 'oscar@perch.demo', 'user'],
  ['u_priya_s', 'Priya Sethi', 'priya.s@perch.demo', 'user'],
];
const USER_IDS = NEW_USERS.map((u) => u[0]);

// ---------------------------------------------------------------------------
// venues
// ---------------------------------------------------------------------------
// axes = [wifi, power, quiet, welcome] (1–5, same scale the app uses)
// quality = the venue's true crowd average; reviews are drawn around it.
const VENUES = [
  {
    slug: 'friends-house-cafe', name: 'Friends House Café', cat: 'community_hall',
    lat: 51.5262, lng: -0.1330, addr: '173-177 Euston Road', postcode: 'NW1 2BJ',
    hours: 'allDay', axes: [4, 4, 5, 5], buy: 0, min: null,
    price: 'Free to sit. The café sells a decent lunch if you want one.',
    seats: 90, desk: 40, limit: null, stepFree: 1, accToilet: 1, toilets: 1,
    verified: 1, quality: 4.7, pop: 2.2,
    desc: 'A Quaker meeting house with a calm café and a garden room. Free, quiet, and nobody hurries you out.',
    tip: 'The garden room at the back is the quietest place in Bloomsbury after 3pm.',
  },
  {
    slug: 'senate-house-library', name: 'Senate House Library', cat: 'library',
    lat: 51.5212, lng: -0.1300, addr: 'Malet Street', postcode: 'WC1E 7HU',
    hours: 'library', axes: [4, 4, 5, 3], buy: 1, min: 5,
    price: 'Day pass £5; free if you have a University of London library card.',
    seats: 120, desk: 60, limit: null, stepFree: 1, accToilet: 1, toilets: 1,
    verified: 1, quality: 4.2, pop: 1.6,
    desc: 'Proper research library silence, tall windows, and a lot of desks. You need a pass at the desk.',
    tip: 'Fourth floor reading room has the best light and the fewest people.',
  },
  {
    slug: 'russell-square-cafe', name: 'Russell Square Café', cat: 'cafe',
    lat: 51.5215, lng: -0.1255, addr: 'Russell Square Gardens', postcode: 'WC1B 5BE',
    hours: 'cafe', axes: [3, 2, 3, 4], buy: 1, min: 3.2,
    price: 'Buy a drink — around £3.20.', seats: 60, desk: 20, limit: 90,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 3.6, pop: 1.4,
    desc: 'Kiosk café in the square with outdoor tables. Lovely in summer, useless when it rains.',
    tip: 'Shelter under the plane trees on the east side; power is a rumour.',
  },
  {
    slug: 'conway-hall', name: 'Conway Hall Library', cat: 'community_hall',
    lat: 51.5202, lng: -0.1185, addr: '25 Red Lion Square', postcode: 'WC1R 4RL',
    hours: 'office', axes: [4, 3, 5, 4], buy: 0, min: null,
    price: 'Free. Donations welcome.', seats: 50, desk: 25, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.4, pop: 0.9,
    desc: 'A humanist hall with a small, genuinely silent reading room and very fast wifi.',
    tip: 'Sign in at reception, then the room to the left of the stairs.',
  },
  {
    slug: 'october-gallery', name: 'October Gallery Café', cat: 'other',
    lat: 51.5200, lng: -0.1240, addr: '24 Old Gloucester Street', postcode: 'WC1N 3AL',
    hours: 'office', axes: [3, 2, 4, 4], buy: 1, min: 3.5,
    price: 'Buy a coffee to use a table.', seats: 30, desk: 12, limit: null,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 3.9, pop: 0.5,
    desc: 'Small gallery café with changing exhibitions. Quiet on weekdays, closed at weekends.',
    tip: 'The back table by the window has the only working socket.',
  },
  {
    slug: 'waterstones-tcr', name: 'Waterstones Tottenham Court Road', cat: 'cafe',
    lat: 51.5165, lng: -0.1305, addr: '19-23 Tottenham Court Road', postcode: 'WC2H 9JA',
    hours: 'cafe', axes: [4, 2, 5, 4], buy: 1, min: 3.8,
    price: 'Buy a drink — £3.80 minimum for a table.', seats: 40, desk: 18, limit: 90,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 4.0, pop: 1.1,
    desc: 'Top-floor bookshop café. Silent by default and tolerant of laptops.',
    tip: 'Top floor, far corner. The stairs are steep — no lift.',
  },
  {
    slug: 'curzon-bloomsbury', name: 'Curzon Bloomsbury Lounge', cat: 'other',
    lat: 51.5236, lng: -0.1225, addr: 'The Brunswick, Marchmont Street', postcode: 'WC1N 1AW',
    hours: 'evening', axes: [3, 3, 4, 4], buy: 0, min: null,
    price: 'Free to sit in the lounge; the bar is optional.', seats: 60, desk: 20, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 3.8, pop: 0.8,
    desc: 'Cinema lounge with deep chairs and low light. Open late, quiet between screenings.',
    tip: 'Weekday afternoons before 5pm are almost empty.',
  },
  {
    slug: 'kaffeine', name: 'Kaffeine', cat: 'cafe',
    lat: 51.5185, lng: -0.1395, addr: '66 Great Titchfield Street', postcode: 'W1W 6QJ',
    hours: 'cafe', axes: [4, 1, 3, 3], buy: 1, min: 3.5,
    price: 'Buy a coffee — about £3.50.', seats: 30, desk: 8, limit: 60,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 4.1, pop: 1.5,
    desc: 'Excellent coffee, tiny room, one communal table. Fine for an hour, not for a morning.',
    tip: 'The window bar seats two and has the only sockets.',
  },
  {
    slug: 'lantana-fitzrovia', name: 'Lantana Fitzrovia', cat: 'cafe',
    lat: 51.5188, lng: -0.1370, addr: '13 Charlotte Place', postcode: 'W1T 1SN',
    hours: 'cafe', axes: [4, 2, 3, 4], buy: 1, min: 3.8,
    price: 'Buy a drink or a pastry.', seats: 40, desk: 14, limit: 90,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 4.0, pop: 1.2,
    desc: 'Antipodean café with a back room that is quietly laptop-friendly before noon.',
    tip: 'Ask for the back room — the front is all takeaway traffic.',
  },
  {
    slug: 'grind-fitzrovia', name: 'Grind', cat: 'cafe',
    lat: 51.5186, lng: -0.1385, addr: '32 Great Portland Street', postcode: 'W1W 7LZ',
    hours: 'cafeLate', axes: [4, 2, 2, 3], buy: 1, min: 4.0,
    price: 'Buy a drink — around £4.', seats: 50, desk: 15, limit: 90,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 3.5, pop: 1.3,
    desc: 'Cocktail bar by night, café by day. Music is loud after 6pm.',
    tip: 'Daytime only. After 6pm this is a bar and you will be asked to move.',
  },
  {
    slug: 'attendant-fitzrovia', name: 'Attendant Coffee', cat: 'cafe',
    lat: 51.5197, lng: -0.1385, addr: '27-29 Foley Street', postcode: 'W1W 6YF',
    hours: 'cafe', axes: [3, 1, 4, 4], buy: 1, min: 3.6,
    price: 'Buy a coffee.', seats: 24, desk: 10, limit: 75,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 4.0, pop: 0.9,
    desc: 'Former Victorian toilet turned tiny café. Quiet, friendly, and you will make friends with the neighbours.',
    tip: 'Down the steps — it is small, so arrive before 11.',
  },
  {
    slug: 'riding-house-cafe', name: 'The Riding House Café', cat: 'cafe',
    lat: 51.5185, lng: -0.1410, addr: '43-51 Great Titchfield Street', postcode: 'W1W 7PQ',
    hours: 'cafe', axes: [4, 2, 2, 2], buy: 1, min: 5.0,
    price: 'Proper restaurant prices — £5 minimum, realistically more.', seats: 70, desk: 18, limit: 90,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 3.4, pop: 1.4,
    desc: 'All-day brasserie. Great food, but tables are for eating and staff will say so.',
    tip: 'Not a work venue at lunch. Early morning is the only realistic window.',
  },
  {
    slug: 'hoxton-holborn', name: 'The Hoxton Holborn Lobby', cat: 'hotel_lobby',
    lat: 51.5165, lng: -0.1230, addr: '199-206 High Holborn', postcode: 'WC1V 7BD',
    hours: 'allDay', axes: [4, 4, 4, 3], buy: 1, min: 6.0,
    price: 'Buy something from the bar — about £6.', seats: 60, desk: 25, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 3.9, pop: 1.8,
    desc: 'Open-house hotel lobby with big tables, fast wifi and a permanent hum of laptops. Open all night.',
    tip: 'The long table by the back wall has power strips every two seats.',
  },
  {
    slug: 'rosewood-london', name: 'Rosewood London Lobby', cat: 'hotel_lobby',
    lat: 51.5175, lng: -0.1180, addr: '252 High Holborn', postcode: 'WC1V 7EN',
    hours: 'allDay', axes: [4, 4, 4, 3], buy: 1, min: 8.0,
    price: 'Bar prices — expect £8 for a coffee and a seat.', seats: 40, desk: 15, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.0, pop: 1.0,
    desc: 'Grand lobby with armchairs and a mirrored bar. Quiet, formal, expensive.',
    tip: 'Armchairs by the fireplace are the quietest; the bar gets busy at 6pm.',
  },
  {
    slug: 'foyles-cafe', name: 'Foyles Café', cat: 'cafe',
    lat: 51.5145, lng: -0.1290, addr: '107 Charing Cross Road', postcode: 'WC2H 0DT',
    hours: 'cafe', axes: [4, 1, 5, 4], buy: 1, min: 3.9,
    price: 'Buy a drink — £3.90.', seats: 30, desk: 12, limit: 90,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 4.1, pop: 1.0,
    desc: 'Bookshop café on the fifth floor. Silent, bookish, and the plugs are all taken by 11am.',
    tip: 'Fifth floor. There is a lift, unlike most bookshop cafés.',
  },
  {
    slug: 'pret-tcr', name: 'Pret Tottenham Court Road', cat: 'cafe',
    lat: 51.5195, lng: -0.1350, addr: '135 Tottenham Court Road', postcode: 'W1T 7JZ',
    hours: 'cafe', axes: [4, 2, 2, 3], buy: 1, min: 3.0,
    price: 'Buy anything — about £3.', seats: 50, desk: 12, limit: 45,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 3.2, pop: 2.4,
    desc: 'Reliable, busy, and everyone knows it. Fine for 45 minutes between meetings.',
    tip: 'Downstairs is quieter than the window bar; both are loud at lunch.',
  },
  {
    slug: 'ole-and-steen', name: 'Ole & Steen', cat: 'cafe',
    lat: 51.5175, lng: -0.1330, addr: '283 Regent Street', postcode: 'W1B 2HF',
    hours: 'cafe', axes: [4, 2, 3, 3], buy: 1, min: 3.5,
    price: 'Buy a coffee and a pastry.', seats: 60, desk: 15, limit: 60,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 3.7, pop: 1.7,
    desc: 'Big Nordic bakery with long tables. Survivable if you take a corner seat off-peak.',
    tip: 'First floor has more space and fewer elbows.',
  },
  {
    slug: 'barbican-library', name: 'Barbican Library', cat: 'library',
    lat: 51.5199, lng: -0.0937, addr: 'Silk Street', postcode: 'EC2Y 8DS',
    hours: 'library', axes: [4, 4, 5, 4], buy: 0, min: null,
    price: 'Free, no membership needed to sit and read.', seats: 80, desk: 35, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.5, pop: 1.1,
    desc: 'The City’s best free workroom and almost nobody knows. Silent, bright, and open late on weekdays.',
    tip: 'Study tables by the music library have power and the least foot traffic.',
  },
  {
    slug: 'zetter-townhouse', name: 'The Zetter Townhouse Lobby', cat: 'hotel_lobby',
    lat: 51.5223, lng: -0.1049, addr: '49-50 St John’s Square', postcode: 'EC1V 4JJ',
    hours: 'allDay', axes: [4, 3, 4, 3], buy: 1, min: 6.5,
    price: 'Buy a drink from the bar.', seats: 25, desk: 10, limit: null,
    stepFree: 0, accToilet: 0, toilets: 1, verified: 0, quality: 3.7, pop: 0.6,
    desc: 'Tiny, eccentric hotel lounge. Good for one call and a quiet hour, not a full day.',
    tip: 'Two seats by the window have sockets. Ask before you move the furniture.',
  },
  {
    slug: 'st-john-bar', name: 'St John Bar', cat: 'bar',
    lat: 51.5219, lng: -0.1015, addr: '26 St John Street', postcode: 'EC1M 4AY',
    hours: 'evening', axes: [2, 1, 2, 1], buy: 1, min: 8.0,
    price: 'Restaurant prices. This is not a café.', seats: 40, desk: 5, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 0, quality: 2.6, pop: 1.2,
    desc: 'A famous restaurant with a bar. Laptops are not welcome and the room is loud. Listed so you know it exists.',
    tip: 'Not a workspace. Included deliberately as a counter-example.',
  },
  {
    slug: 'museum-of-the-home', name: 'Museum of the Home Café', cat: 'museum',
    lat: 51.5285, lng: -0.0790, addr: '136 Kingsland Road', postcode: 'E2 8EA',
    hours: 'museum', axes: [4, 3, 4, 4], buy: 0, min: null,
    price: 'Free to sit in the garden and café.', seats: 60, desk: 20, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.2, pop: 0.7,
    desc: 'Museum café opening onto a walled garden. Quiet on weekdays, chaotic at weekends.',
    tip: 'Garden tables have power and shade; the indoor café is louder.',
  },
  {
    slug: 'lse-library', name: 'LSE Library', cat: 'library',
    lat: 51.5145, lng: -0.1160, addr: '10 Portugal Street', postcode: 'WC2A 2HD',
    hours: 'library', axes: [4, 4, 5, 2], buy: 0, min: null,
    price: 'Free, but you need a visitor pass and photo ID at the desk.', seats: 200, desk: 90, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.3, pop: 1.3,
    desc: 'Enormous, silent, and strictly for study. Access is checked, so budget ten minutes at reception.',
    tip: 'Bring photo ID. Visitor passes stop at 5pm.',
  },
  {
    slug: 'festival-hall-foyer', name: 'Royal Festival Hall Foyer', cat: 'other',
    lat: 51.5055, lng: -0.1168, addr: 'Southbank Centre, Belvedere Road', postcode: 'SE1 8XX',
    hours: 'allDay', axes: [4, 3, 3, 5], buy: 0, min: null,
    price: 'Free. Nobody will ask you to buy anything.', seats: 300, desk: 80, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.1, pop: 2.6,
    desc: 'Vast free foyer with tables, sockets and a river view. Busy but there is always a seat somewhere.',
    tip: 'Level 2 by the river has the most sockets. Avoid concert nights.',
  },
  {
    slug: 'courtauld-cafe', name: 'The Courtauld Café', cat: 'museum',
    lat: 51.5110, lng: -0.1170, addr: 'Somerset House, Strand', postcode: 'WC2R 1LA',
    hours: 'museum', axes: [4, 2, 4, 4], buy: 1, min: 4.5,
    price: 'Buy a coffee to use the café tables.', seats: 40, desk: 15, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 0, quality: 4.0, pop: 0.6,
    desc: 'Gallery café in Somerset House. Calm weekday mornings, packed with students by 2pm.',
    tip: 'Go before noon. The courtyard outside is free but has no shade.',
  },
  {
    slug: 'regents-park-cafe', name: 'Regent’s Park Café', cat: 'cafe',
    lat: 51.5270, lng: -0.1470, addr: 'Inner Circle, Regent’s Park', postcode: 'NW1 4NR',
    hours: 'cafe', axes: [3, 1, 3, 4], buy: 1, min: 3.8,
    price: 'Buy a drink — around £3.80.', seats: 80, desk: 20, limit: null,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 3.6, pop: 1.0,
    desc: 'Park café with outdoor seating. Good for a sunny hour, hopeless for a full day.',
    tip: 'Bring a battery. The two sockets are inside and always taken.',
  },
  {
    slug: 'camden-town-library', name: 'Camden Town Library', cat: 'library',
    lat: 51.5390, lng: -0.1425, addr: 'Crowndale Road', postcode: 'NW1 1TR',
    hours: 'library', axes: [4, 3, 5, 5], buy: 0, min: null,
    price: 'Free. No membership needed to sit.', seats: 70, desk: 30, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 1, quality: 4.4, pop: 0.8,
    desc: 'Ordinary, excellent local library. Quiet, welcoming, and there is always a desk.',
    tip: 'First floor desks look over the street; the children’s library is on the ground floor.',
  },
  {
    slug: 'starbucks-tcr', name: 'Starbucks Tottenham Court Road', cat: 'cafe',
    lat: 51.5205, lng: -0.1345, addr: '125 Tottenham Court Road', postcode: 'W1T 5AS',
    hours: 'cafe', axes: [4, 3, 2, 3], buy: 1, min: 3.2,
    price: 'Buy anything — about £3.20.', seats: 40, desk: 10, limit: 60,
    stepFree: 1, accToilet: 0, toilets: 1, verified: 0, quality: 3.1, pop: 2.8,
    desc: 'The default. Unreliable seats, reliable wifi, and a queue at 9am.',
    tip: 'Upstairs seats near the back. Downstairs is a corridor.',
  },
  {
    slug: 'the-place-cafe', name: 'The Place Café', cat: 'other',
    lat: 51.5270, lng: -0.1300, addr: '17 Duke’s Road', postcode: 'WC1H 9PY',
    hours: 'office', axes: [3, 2, 4, 4], buy: 1, min: 3.2,
    price: 'Buy a coffee.', seats: 30, desk: 12, limit: null,
    stepFree: 1, accToilet: 1, toilets: 1, verified: 0, quality: 3.8, pop: 0.5,
    desc: 'Dance school café. Quiet in the mornings, full of students at lunch.',
    tip: 'Tables by the window have sockets and the wifi is better there.',
  },
];

// Venues that exist in the admin tables but not in public search — the demo
// needs these or the status filters look broken.
const OFFLINE_VENUES = [
  {
    slug: 'hackney-coffee-yard', name: 'Hackney Coffee Yard', cat: 'cafe',
    lat: 51.5450, lng: -0.0550, addr: '12 Mare Street', postcode: 'E8 4RP',
    status: 'rejected', reason: 'Could not verify a venue at this address. Please add a photo of the entrance.',
    createdBy: 'u_tom',
  },
  {
    slug: 'soho-members-lounge', name: 'Soho Members Lounge', cat: 'coworking',
    lat: 51.5135, lng: -0.1400, addr: '40 Dean Street', postcode: 'W1D 4PR',
    status: 'suspended', reason: 'Two reports that non-members are turned away. Suspended pending clarification.',
    createdBy: 'u_priya',
  },
  {
    slug: 'old-street-kiosk', name: 'Old Street Kiosk', cat: 'cafe',
    lat: 51.5253, lng: -0.0878, addr: 'Old Street Roundabout', postcode: 'EC1V 9NR',
    status: 'archived', reason: null, createdBy: 'u_tom',
  },
  {
    slug: 'the-camden-desk', name: 'The Camden Desk', cat: 'coworking',
    lat: 51.5395, lng: -0.1430, addr: '1 Camden High Street', postcode: 'NW1 7JE',
    status: 'draft', reason: null, createdBy: 'u_tom',
  },
];

// ---------------------------------------------------------------------------
// review text composer — varied, and coherent with the venue's own facts
// ---------------------------------------------------------------------------
const OPENERS = [
  'Worked here for {d}.',
  'Second visit this month.',
  'Popped in for an hour and stayed for three.',
  'Came here to escape a noisy office.',
  'Booked a day here on a friend’s recommendation.',
  'Tried this instead of my usual place.',
  'Back again — it has become my default.',
  'Came in on a Tuesday morning with a deadline.',
];
const DURATIONS = ['two hours', 'a full morning', 'an afternoon', 'four hours'];

function clauses(v) {
  const [wifi, power, quiet, welcome] = v.axes;
  const c = [];
  c.push(quiet >= 4
    ? pick(['Genuinely quiet — I took two calls without apologising.', 'Silent enough that typing felt rude.', 'The quietest room I have worked in all year.'])
    : quiet === 3
      ? pick(['Background hum, fine with headphones.', 'Normal café noise, nothing worse.', 'Busy but not loud.'])
      : pick(['Loud. I gave up on the call and just answered emails.', 'Not somewhere to think — the music is up and everyone is talking.', 'Noisy enough that I cut the session short.']));

  c.push(power >= 4
    ? pick(['A socket at every seat.', 'Power strips along the whole wall.', 'Never had to hunt for a plug.'])
    : power === 3
      ? pick(['A few sockets along the wall, worth arriving early.', 'Power is there if you look for it.'])
      : pick(['Assume you are on battery.', 'One socket for the whole room.']));

  c.push(wifi >= 4
    ? pick(['WiFi held up on video all morning.', 'Fast wifi, no captive portal nonsense.', 'Zero connection problems.'])
    : wifi === 3
      ? pick(['WiFi is fine for email and Slack.', 'Wifi works, just do not plan a big upload.'])
      : pick(['WiFi is the weak point — I tethered from my phone.', 'The wifi dropped twice in an hour.']));

  c.push(welcome >= 4
    ? pick(['Nobody minded me staying.', 'Staff were genuinely relaxed about laptops.', 'I was asked if I wanted a refill, not to move.'])
    : welcome === 3
      ? pick(['Fine as long as you keep ordering.', 'No one said anything, but I kept buying coffee.'])
      : pick(['I felt in the way after about an hour.', 'Table service at lunch — they need the table back.']));

  if (v.buy) c.push(pick([`Spent about £${(v.min ?? 3.5).toFixed(2)} and that felt fair.`, 'You do need to buy something, which is reasonable.']));
  if (v.limit) c.push(pick([`There is a ${v.limit}-minute limit, so plan around it.`, 'The time limit is real — I was politely moved on.']));
  return c;
}

const TITLES_HIGH = ['The benchmark', 'Exactly what I needed', 'Quietest place nearby', 'My new default', 'Worth the walk', 'Genuinely good for work'];
const TITLES_MID = ['Does the job', 'Fine off-peak', 'Good with caveats', 'Reliable if you time it right'];
const TITLES_LOW = ['Not for working', 'Wrong place for a laptop', 'Lovely, but not a desk'];

function reviewBody(v, rating) {
  const parts = clauses(v);
  // Take the opener, then 2–3 clauses, then a closer. Avoids one-note reviews.
  const n = rating >= 4 ? 3 : 2;
  const chosen = [];
  const pool = [...parts];
  for (let i = 0; i < n && pool.length; i++) chosen.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const closer = rating >= 4
    ? pick(['Would come back.', 'I will be back next week.', 'Recommended.', 'Bring a charged laptop and stay a while.'])
    : rating === 3
      ? pick(['Would come back off-peak.', 'Fine for a short session, not a full day.'])
      : pick(['Won’t be back with a laptop.', 'Better as a café than a workspace.']);
  return `${pick(OPENERS).replace('{d}', pick(DURATIONS))} ${chosen.join(' ')} ${closer}`;
}

// ---------------------------------------------------------------------------
// emit
// ---------------------------------------------------------------------------
const out = [];
const line = (s = '') => out.push(s);

line('-- ===========================================================================');
line('--  Perch — DEMO DATA (extended)');
line('--');
line('--  ⚠ GENERATED FILE. Edit scripts/gen-seed.mjs and run `npm run seed:gen`.');
line('--  Applied after db/seed.sql (which holds the hand-written core + the 4 demo');
line('--  accounts). All timestamps are relative to when the seed is applied, so');
line('--  `npm run db:reset` right before a demo always produces fresh live reports.');
line('--');
line('--  Venue names and coordinates are real central-London places. Prices, hours,');
line('--  desk facts and reviews are illustrative demo data, not verified claims.');
line('-- ===========================================================================');
line('PRAGMA foreign_keys = ON;');
line();

// ---- users
line('-- Additional demo users. Every account uses the password: perchdemo123');
line('INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES');
line(
  NEW_USERS.map(([id, name, email, role]) =>
    ` (${q(id)}, ${q(email)}, ${q(name)}, ${q(hashFor(id))}, ${q(role)}, datetime('now','-${int(40, 120)} days'))`,
  ).join(',\n') + ';',
);
line();

// ---- venues
const venueCols = `id, slug, name, category, description, seat_tip, address_line1, city, postcode,
  lat, lng, geohash, price_note, buy_in_required, min_spend_gbp, total_seats, desk_seats,
  time_limit_minutes, wifi, power, quiet, welcome, step_free, accessible_toilet, has_toilets,
  opening_hours, status, rejection_reason, suspend_reason, verified, completeness,
  created_by, created_at, published_at`;

const venueRows = [];
const VENUE_META = new Map();

VENUES.forEach((v, i) => {
  const id = `v_${v.slug.replace(/^the-/, '').replace(/-/g, '_').slice(0, 22)}`;
  VENUE_META.set(v.slug, { ...v, id });
  const complete = 0.78 + (i % 5) * 0.04;
  venueRows.push(` (${q(id)}, ${q(v.slug)}, ${q(v.name)}, ${q(v.cat)}, ${q(v.desc)}, ${q(v.tip)},
   ${q(v.addr)}, 'London', ${q(v.postcode)}, ${v.lat}, ${v.lng}, ${q(geohash(v.lat, v.lng))},
   ${q(v.price)}, ${v.buy}, ${v.min ?? 'NULL'}, ${v.seats}, ${v.desk}, ${v.limit ?? 'NULL'},
   ${v.axes[0]}, ${v.axes[1]}, ${v.axes[2]}, ${v.axes[3]}, ${v.stepFree}, ${v.accToilet}, ${v.toilets},
   ${q(hoursJson(v.hours))}, 'published', NULL, NULL, ${v.verified}, ${complete.toFixed(2)},
   ${q('u_sam')}, datetime('now','-${int(20, 90)} days'), datetime('now','-${int(18, 88)} days'))`);
});

OFFLINE_VENUES.forEach((v, i) => {
  const id = `v_${v.slug.replace(/^the-/, '').replace(/-/g, '_')}`;
  VENUE_META.set(v.slug, { ...v, id, axes: [3, 3, 3, 3], buy: 0, min: null, limit: null, seats: 20, desk: 8, verified: 0, pop: 0.1, quality: 3.5 });
  venueRows.push(` (${q(id)}, ${q(v.slug)}, ${q(v.name)}, ${q(v.cat)}, ${q('Demo listing used to exercise the admin workflow.')}, NULL,
   ${q(v.addr)}, 'London', ${q(v.postcode)}, ${v.lat}, ${v.lng}, ${q(geohash(v.lat, v.lng))},
   NULL, 0, NULL, 20, 8, NULL, 3, 3, 3, 3, 0, 0, 1,
   '{}', ${q(v.status)}, ${q(v.reason)}, ${q(v.reason)}, 0, ${(0.2 + i * 0.05).toFixed(2)},
   ${q(v.createdBy)}, datetime('now','-${int(2, 14)} days'), NULL)`);
});

line('-- Extra venues: 28 published across central London + 4 in non-public states.');
line(`INSERT INTO venues (${venueCols}) VALUES`);
line(venueRows.join(',\n') + ';');
line();

// ---- venue members: give the two operator demos more than one venue each
line('-- Ownership: Tom and Priya each manage several venues (multi-venue console demo).');
line('INSERT OR IGNORE INTO venue_members (venue_id, user_id, role, granted_at, granted_by) VALUES');
line([
  ['friends-house-cafe', 'u_tom', 'owner'],
  ['kaffeine', 'u_tom', 'owner'],
  ['festival-hall-foyer', 'u_priya', 'owner'],
  ['camden-town-library', 'u_priya', 'owner'],
  ['senate-house-library', 'u_priya', 'manager'],
]
  .map(([slug, uid, role]) => ` (${q(VENUE_META.get(slug).id)}, ${q(uid)}, ${q(role)}, datetime('now','-${int(10, 40)} days'), 'u_sam')`)
  .join(',\n') + ';');
line();

// ---- availability reports
// Rules: never for u_maya (keeps the demo check-in rate-limit-free), fresh only
// if the venue is open right now; otherwise deliberately stale so it decays.
line('-- Live seat reports. Fresh ones for venues that are open now; the rest are');
line('-- deliberately 2–4 hours old so the 90-minute decay is visible in the demo.');
const reportRows = [];
let reportN = 0;
for (const v of VENUES) {
  const meta = VENUE_META.get(v.slug);
  const open = isOpenNow(v.hours);
  if (!open) {
    if (chance(0.5)) {
      reportRows.push(
        ` ('a_d${reportN++}', ${q(meta.id)}, ${q(pick(USER_IDS))}, ${q(pick(['seats_free', 'filling_up', 'no_seats']))}, NULL, 'user', datetime('now','-${int(150, 300)} minutes'))`,
      );
    }
    continue;
  }
  if (chance(0.12)) continue; // a few venues with no reports → the "be the first" state
  const count = v.pop > 1.8 ? int(2, 4) : int(1, 3);
  for (let i = 0; i < count; i++) {
    const state = pick(
      v.pop > 2
        ? ['no_seats', 'filling_up', 'filling_up', 'seats_free']
        : ['seats_free', 'seats_free', 'filling_up', 'no_seats'],
    );
    reportRows.push(
      ` ('a_d${reportN++}', ${q(meta.id)}, ${q(pick(USER_IDS))}, ${q(state)}, ${q(chance(0.25) ? pick(['busy by the window', 'back room is empty', 'two tables left', 'long queue at the counter']) : null)}, 'user', datetime('now','-${int(2, 38)} minutes'))`,
    );
  }
}
line('INSERT INTO availability_reports (id, venue_id, user_id, state, note, source, created_at) VALUES');
line(reportRows.join(',\n') + ';');
line();

// ---- reviews
line('-- Reviews. Ratings are drawn around each venue\'s true quality, so scores');
line('-- spread realistically (some 4.6s, some 3.1s) instead of clustering at 5.');
const reviewRows = [];
const reviewIdsByVenue = new Map();
const usedUsersByVenue = new Map();
let reviewN = 0;
const usedTitles = new Map();

/** One review per user per venue is enforced by a unique index — respect it. */
function pickUser(venueId) {
  const used = usedUsersByVenue.get(venueId) ?? new Set();
  let user = pick(USER_IDS);
  let guard = 0;
  while (used.has(user) && guard++ < 60) user = pick(USER_IDS);
  if (guard >= 60) return null; // pool exhausted → anonymous review (allowed)
  used.add(user);
  usedUsersByVenue.set(venueId, used);
  return user;
}

/** Builds one review INSERT tuple and remembers its id (used for report fixtures). */
function makeReview(meta, venueSlug, ratingOverride = null) {
  const v = meta;
  const id = `rd_${reviewN++}`;
  const rating = ratingOverride ?? clamp(Math.round(v.quality + (rnd() - 0.5) * 2.2), 1, 5);
  const axis = (i) => clamp(Math.round(v.axes[i] + (rnd() - 0.5) * 1.6), 1, 5);
  const band = rating >= 4 ? TITLES_HIGH : rating === 3 ? TITLES_MID : TITLES_LOW;
  const seen = usedTitles.get(venueSlug) ?? new Set();
  const title = band.find((t) => !seen.has(t)) ?? pick(band);
  seen.add(title);
  usedTitles.set(venueSlug, seen);

  const body = reviewBody(v, rating);
  const user = pickUser(v.id);
  const days = int(1, 42);

  if (!reviewIdsByVenue.has(venueSlug)) reviewIdsByVenue.set(venueSlug, []);
  reviewIdsByVenue.get(venueSlug).push(id);

  return ` ('${id}', ${q(v.id)}, ${q(user)}, ${rating}, ${axis(0)}, ${axis(1)}, ${axis(2)}, ${axis(3)},
   ${q(title)}, ${q(body)}, date('now','-${days} days'), ${v.buy ? (v.min ?? 3.5).toFixed(2) : 'NULL'},
   'published', ${int(0, 18)}, datetime('now','-${days} days','-${int(0, 20)} hours'))`;
}

line('INSERT INTO reviews (id, venue_id, user_id, rating, wifi, power, quiet, welcome,');
line('  title, body, visited_on, spend_gbp, status, helpful_count, created_at) VALUES');
for (const v of VENUES) {
  const meta = VENUE_META.get(v.slug);
  const n = clamp(Math.round(v.pop * 1.8 + rnd() * 2), 2, 8);
  for (let i = 0; i < n; i++) reviewRows.push(makeReview(meta, v.slug));
}
line(reviewRows.join(',\n') + ';');
line();

// ---- top-up reviews for base venues (never v_bl: its score of 95 is asserted)
line('-- Top-ups so a few base venues show a Perch Score instead of "New".');
line('-- (british-library-cafe is deliberately untouched — its score is a test fixture.)');
const TOPUPS = [
  ['v_ozone', { axes: [5, 3, 3, 2], buy: true, min: 4.0, limit: 90, quality: 3.5 }, 3],
  ['v_bm', { axes: [4, 2, 2, 3], buy: false, min: null, limit: null, quality: 2.9 }, 3],
  ['v_building', { axes: [4, 3, 4, 4], buy: false, min: null, limit: null, quality: 4.0 }, 3],
  ['v_waterstones', { axes: [4, 2, 5, 4], buy: true, min: 3.8, limit: 90, quality: 4.0 }, 3],
  ['v_ucl', { axes: [5, 5, 4, 3], buy: false, min: null, limit: null, quality: 4.4 }, 2],
  ['v_pancras', { axes: [4, 3, 4, 3], buy: true, min: 6.0, limit: null, quality: 3.6 }, 4],
  ['v_bloomsbury', { axes: [4, 3, 4, 4], buy: true, min: 3.5, limit: 120, quality: 4.2 }, 2],
  ['v_barbican', { axes: [4, 3, 4, 4], buy: false, min: null, limit: null, quality: 4.0 }, 2],
  ['v_wellcome', { axes: [4, 4, 5, 5], buy: false, min: null, limit: null, quality: 4.4 }, 2],
];
const topupRows = [];
for (const [id, meta, n] of TOPUPS) {
  for (let i = 0; i < n; i++) topupRows.push(makeReview({ ...meta, id }, id));
}
line('INSERT INTO reviews (id, venue_id, user_id, rating, wifi, power, quiet, welcome,');
line('  title, body, visited_on, spend_gbp, status, helpful_count, created_at) VALUES');
line(topupRows.join(',\n') + ';');
line();

// ---- offers
line('-- Offers and advertising.');
line('--   friends-house-cafe runs an ACTIVE sponsored slot: 24h venue, always open,');
line('--   so the "Sponsored" label is visible in the demo at any hour.');
line('--   the-hoxton-holborn has one pending review (admin queue) and st-john one rejected.');
const OFFS = [
  ['friends-house-cafe', 'u_tom', 'sponsored', 'Quiet room, free to sit', 'The garden room is open to anyone working — no purchase needed.', '/venue/friends-house-cafe', -6, 21, 'active', 2140, 168],
  ['kaffeine', 'u_tom', 'offer', 'Free filter refill after 3pm', 'Working through the afternoon? Filter refills are on us after 3.', '/venue/kaffeine', -3, 18, 'active', 640, 52],
  ['festival-hall-foyer', 'u_priya', 'offer', 'Free desks by the river', 'Level 2 foyer, sockets and a view. Always free.', '/venue/festival-hall-foyer', -10, 30, 'active', 3120, 240],
  ['hoxton-holborn', 'u_sam', 'sponsored', 'Lobby desks, open all night', 'Long tables, power strips, and nobody minds how long you stay.', '/venue/hoxton-holborn', 1, 20, 'pending_review', 0, 0],
  ['st-john-bar', 'u_sam', 'sponsored', 'Bar seating', 'Not a workspace — submitted to test that advertising cannot override facts.', '/venue/st-john-bar', 1, 14, 'rejected', 0, 0],
  ['barbican-library', 'u_priya', 'offer', 'Silent study until 8pm', 'The City’s quietest free desks, four minutes from the Barbican.', '/venue/barbican-library', -5, 25, 'paused', 410, 19],
];
line(`INSERT INTO offers (id, venue_id, created_by, kind, title, body, cta_label, cta_url,
  starts_at, ends_at, status, rejection_reason, impressions, clicks, reviewed_by, reviewed_at, created_at) VALUES`);
line(
  OFFS.map(([slug, uid, kind, title, body, cta, startD, endD, status, imp, clk], i) =>
    ` (${q(`o_d${i + 1}`)}, ${q(VENUE_META.get(slug).id)}, ${q(uid)}, ${q(kind)}, ${q(title)}, ${q(body)},
   'See the venue', ${q(cta)}, datetime('now','${startD >= 0 ? '+' : ''}${startD} days'), datetime('now','+${endD} days'),
   ${q(status)}, ${q(status === 'rejected' ? 'Laptops are not welcome at this venue; declined under the advertising policy.' : null)},
   ${imp}, ${clk}, ${q('u_sam')}, datetime('now','-2 days'), datetime('now','-${int(6, 12)} days'))`,
  ).join(',\n') + ';',
);
line();

// ---- saved venues
line('-- Saved venues, so the Saved tab and the offline demo are not empty.');
const saves = [
  ['u_maya', 'friends-house-cafe'], ['u_maya', 'barbican-library'],
  ['u_maya', 'festival-hall-foyer'], ['u_maya', 'hoxton-holborn'],
  ['u_tom', 'kaffeine'], ['u_tom', 'hoxton-holborn'],
  ['u_priya', 'friends-house-cafe'], ['u_priya', 'camden-town-library'],
  ['u_ada', 'friends-house-cafe'], ['u_ada', 'senate-house-library'],
  ['u_ben', 'kaffeine'], ['u_ben', 'festival-hall-foyer'],
  ['u_chloe', 'hoxton-holborn'], ['u_dev', 'barbican-library'],
  ['u_elif', 'friends-house-cafe'], ['u_finn', 'lse-library'],
  ['u_grace', 'festival-hall-foyer'], ['u_hugo', 'courtauld-cafe'],
].filter(([, slug]) => VENUE_META.has(slug));

line('INSERT OR IGNORE INTO saved_venues (user_id, venue_id, created_at) VALUES');
line(
  saves.map(([uid, slug]) => ` (${q(uid)}, ${q(VENUE_META.get(slug).id)}, datetime('now','-${int(1, 30)} days'))`).join(',\n') + ';',
);
line();

// ---- reports
line('-- Flags: a low-power review with 2 open reports (triggers the auto-hide');
line('-- threshold at 3), an actioned venue report, and an open offer report.');
const lowPowerReview = reviewIdsByVenue.get('kaffeine')?.[0] ?? 'rd_0';
line('INSERT INTO content_reports (id, reporter_id, subject_type, subject_id, reason, detail, status, created_at) VALUES');
line([
  ` ('cr_d1', 'u_ada', 'review', ${q(lowPowerReview)}, 'inaccurate', 'Claims there is power at every seat. There is one socket, by the window.', 'open', datetime('now','-4 hours'))`,
  ` ('cr_d2', 'u_ben', 'review', ${q(lowPowerReview)}, 'inaccurate', 'Same — I could not find a socket either.', 'open', datetime('now','-3 hours'))`,
  ` ('cr_d3', 'u_chloe', 'venue', ${q(VENUE_META.get('riding-house-cafe').id)}, 'not_free', 'Asked to leave at 12:30 because we were not ordering food.', 'actioned', datetime('now','-9 days'))`,
  ` ('cr_d4', 'u_dev', 'offer', 'o_d1', 'spam', 'Sponsorship, not a genuine offer.', 'open', datetime('now','-20 hours'))`,
].join(',\n') + ';');
line();

// ---- analytics
line('-- 30 days of analytics, weighted by each venue\'s popularity, so the operator');
line('-- dashboard and admin metrics show believable numbers instead of "1 view".');
const events = [];
let evN = 0;
const ev = (type, venueId, userId, meta, minutesAgo) =>
  events.push(
    ` ('e_d${evN++}', ${q(type)}, ${venueId ? q(venueId) : 'NULL'}, ${userId ? q(userId) : 'NULL'}, ${meta ? q(JSON.stringify(meta)) : 'NULL'}, datetime('now','-${minutesAgo} minutes'))`,
  );

for (const v of VENUES) {
  const meta = VENUE_META.get(v.slug);
  const views = Math.round(v.pop * 34) + int(3, 12);
  for (let i = 0; i < views; i++) {
    // skew recent: younger events are more likely
    const minutes = Math.round(Math.pow(rnd(), 1.6) * 30 * 24 * 60);
    ev('view', meta.id, chance(0.35) ? pick(USER_IDS) : null, chance(0.4) ? { source: pick(['search', 'map', 'saved']) } : null, minutes);
    if (chance(0.16)) ev('directions_click', meta.id, null, null, minutes);
    if (chance(0.05)) ev('checkin', meta.id, null, null, minutes);
  }
}
// Searches, for the "top searched areas" metric.
for (let i = 0; i < 60; i++) {
  ev('search', null, null, {
    q: pick(['', 'quiet with power', 'free desk', 'library', 'late']),
    lat: Number((51.5246 + (rnd() - 0.5) * 0.02).toFixed(3)),
    lng: Number((-0.134 + (rnd() - 0.5) * 0.02).toFixed(3)),
  }, int(1, 30 * 24 * 60));
}
line('INSERT INTO analytics_events (id, type, venue_id, user_id, meta, created_at) VALUES');
line(events.join(',\n') + ';');
line();

// ---- audit
line('-- Audit trail for the admin view.');
line(`INSERT INTO audit_log (id, actor_id, actor_email, action, subject_type, subject_id, before_json, after_json, created_at) VALUES`);
line([
  ` ('au_d1','u_sam','sam@perch.demo','venue.approve','venue',${q(VENUE_META.get('friends-house-cafe').id)},'{"status":"pending"}','{"status":"published"}',datetime('now','-40 days'))`,
  ` ('au_d2','u_sam','sam@perch.demo','venue.verify','venue',${q(VENUE_META.get('friends-house-cafe').id)},'{"verified":0}','{"verified":1}',datetime('now','-39 days'))`,
  ` ('au_d3','u_sam','sam@perch.demo','offer.approve','offer','o_d1','{"status":"pending_review"}','{"status":"active"}',datetime('now','-6 days'))`,
  ` ('au_d4','u_sam','sam@perch.demo','offer.reject','offer','o_d5','{"status":"pending_review"}','{"status":"rejected"}',datetime('now','-2 days'))`,
  ` ('au_d5','u_sam','sam@perch.demo','venue.suspend','venue',${q(VENUE_META.get('soho-members-lounge').id)},'{"status":"published"}','{"status":"suspended"}',datetime('now','-11 days'))`,
  ` ('au_d6','u_sam','sam@perch.demo','venue.reject','venue',${q(VENUE_META.get('hackney-coffee-yard').id)},'{"status":"pending"}','{"status":"rejected"}',datetime('now','-8 days'))`,
  ` ('au_d7','u_sam','sam@perch.demo','config.update','config','app',NULL,'{"ads_enabled":"true"}',datetime('now','-3 days'))`,
  ` ('au_d8','u_priya','priya@perch.demo','venue.update','venue',${q(VENUE_META.get('barbican-library').id)},NULL,'{"quiet":5}',datetime('now','-5 days'))`,
].join(',\n') + ';');
line();

line('-- Sanity: 28 published new venues, ~160 reviews, live reports only where open.');
line('-- SELECT status, COUNT(*) FROM venues GROUP BY status;');
line('-- SELECT COUNT(*) FROM reviews;');
line('-- SELECT COUNT(*) FROM analytics_events;');

writeFileSync('db/seed-demo.sql', out.join('\n') + '\n');
console.log(`✓ db/seed-demo.sql written — ${VENUES.length} published venues, ${OFFLINE_VENUES.length} admin-only, ${reviewRows.length + topupRows.length} reviews, ${reportN} live reports, ${events.length} analytics events`);
