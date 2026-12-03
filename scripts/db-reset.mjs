// Reset the local demo database: schema + hand-written core + generated demo data.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const FILE = '.data/perch.db';
mkdirSync('.data', { recursive: true });
for (const suffix of ['', '-wal', '-shm']) {
  const p = FILE + suffix;
  if (existsSync(p)) rmSync(p);
}

const db = new DatabaseSync(FILE);
db.exec('PRAGMA foreign_keys = ON;');
for (const file of ['db/schema.sql', 'db/seed.sql', 'db/seed-demo.sql']) {
  if (!existsSync(file)) {
    console.warn(`! ${file} missing — skipping`);
    continue;
  }
  db.exec(readFileSync(file, 'utf8'));
}

const one = (sql) => db.prepare(sql).get();

console.log('✓ database reset →', FILE);
console.log('  venues     ', JSON.stringify(one("SELECT COUNT(*) n FROM venues WHERE status='published'")).replace(/\D/g, ''), 'published');
console.log('  reviews    ', one('SELECT COUNT(*) n FROM reviews').n);
console.log('  live reports', one('SELECT COUNT(*) n FROM availability_reports').n);
console.log('  events     ', one('SELECT COUNT(*) n FROM analytics_events').n);
console.log('  users      ', one('SELECT COUNT(*) n FROM users').n);
db.close();
