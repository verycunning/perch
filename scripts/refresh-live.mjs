// Re-warms live seat reports without wiping the database.
//
// The live signal decays after 90 minutes by design (spec §7.3), which means a
// seed applied at 10am shows "No reports" everywhere by 4pm. Run this right
// before a demo to make the map feel alive again — it keeps any accounts,
// reviews or venues you created while practising.
//
//   npm run demo:live
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { openState, parseHours } from '../src/server/domain.ts';

const FILE = process.env.PERCH_DB ?? '.data/perch.db';
if (!existsSync(FILE)) {
  console.error(`No database at ${FILE}. Run: npm run db:reset`);
  process.exit(1);
}

const db = new DatabaseSync(FILE);
db.exec('PRAGMA foreign_keys = ON;');

const venues = db.prepare('SELECT id, name, opening_hours, timezone FROM venues WHERE status = ?').all('published');
const users = db.prepare("SELECT id FROM users WHERE status = 'active' AND id != 'u_maya'").all().map((u) => u.id);

const STATES = ['seats_free', 'seats_free', 'seats_free', 'filling_up', 'filling_up', 'no_seats'];
const NOTES = [null, null, null, 'back room is empty', 'two tables left', 'busy by the window'];

const insert = db.prepare(
  `INSERT INTO availability_reports (id, venue_id, user_id, state, note, source, created_at)
   VALUES (?, ?, ?, ?, ?, 'user', datetime('now', ?))`,
);

let warmed = 0;
let closed = 0;
let reports = 0;
const openVenues = [];

for (const v of venues) {
  const st = openState(parseHours(v.opening_hours), v.timezone || 'Europe/London');
  if (!st.open) {
    closed++;
    continue;
  }
  openVenues.push(v);
  const count = 1 + Math.floor(Math.random() * 3); // 1–3 reports
  for (let i = 0; i < count; i++) {
    insert.run(
      'a_live_' + crypto.randomUUID().slice(0, 12),
      v.id,
      users[Math.floor(Math.random() * users.length)] ?? null,
      STATES[Math.floor(Math.random() * STATES.length)],
      NOTES[Math.floor(Math.random() * NOTES.length)],
      `-${2 + Math.floor(Math.random() * 33)} minutes`,
    );
    reports++;
  }
  warmed++;
}

// Guarantee the demo has a few green pills. A refresh that happens to roll
// "filling up" everywhere is a bad demo tool, even if the dice were fair.
for (const v of [...openVenues].sort(() => Math.random() - 0.5).slice(0, 3)) {
  insert.run(
    'a_live_' + crypto.randomUUID().slice(0, 12),
    v.id,
    users[Math.floor(Math.random() * users.length)] ?? null,
    'seats_free',
    'just checked — seats free',
    `-${1 + Math.floor(Math.random() * 3)} minutes`,
  );
  reports++;
}

console.log(`✓ live reports refreshed — ${warmed} open venues, ${reports} reports, ${closed} closed (skipped)`);
console.log('  Reports decay after 90 minutes, so run this within an hour of demoing.');
db.close();
