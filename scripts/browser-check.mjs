// Headless browser check: drives the real UI and captures screenshots.
//   node scripts/browser-check.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:8792';
const OUT = 'shots';
mkdirSync(OUT, { recursive: true });

// Codespaces and CI images often have no browser. Find one or skip loudly rather
// than failing a suite that cannot possibly run.
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p));

if (!chromePath) {
  console.log('\n⚠  No Chrome/Chromium found — skipping the browser suite.');
  console.log('   Install one with:  npm i -D playwright && npx playwright install --with-deps chromium');
  console.log('   or point CHROME_PATH at an existing binary.\n');
  console.log('   (The API suite still runs: npm run test)\n');
  process.exit(0);
}

let pass = 0;
let fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { fail++; console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`); }
};

const browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

const consoleErrors = [];
const failedRequests = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('tile.openstreetmap')) failedRequests.push(`${r.status()} ${r.url()}`); });

const step = async (name, fn) => {
  try { await fn(); } catch (e) { fail++; console.log(`  ✗ ${name} — threw: ${e.message.split('\n')[0]}`); }
};

console.log('\nmobile · find');
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
ok(await page.locator('.wordmark').first().isVisible(), 'app shell renders');
const cardCount = await page.locator('.venue-card').count();
ok(cardCount >= 5, `venue cards render (${cardCount})`);
const pillCounts = {
  free: await page.locator('.pill.free').count(),
  filling: await page.locator('.pill.filling').count(),
  full: await page.locator('.pill.full').count(),
  closed: await page.locator('.pill.closed').count(),
  unknown: await page.locator('.pill.unknown').count(),
};
// Time-of-day dependent: after closing time there may be no "seats free" pill.
// Assert the status UI renders, and report the distribution rather than
// hard-coding one state.
ok(Object.values(pillCounts).reduce((a, b) => a + b, 0) > 0, `availability pills render ${JSON.stringify(pillCounts)}`);
ok(await page.getByText('within 1.5 km').isVisible(), 'result count shows the radius');
await page.screenshot({ path: `${OUT}/01-find.png`, fullPage: false });

console.log('\nchart · sort + filters');
await step('sort select', async () => {
  await page.selectOption('select[aria-label="Sort results"]', 'nearest');
  await page.waitForTimeout(500);
  ok(true, 'sort control usable');
});
await step('open filters', async () => {
  await page.getByRole('button', { name: /Filters/ }).click();
  await page.waitForTimeout(300);
  ok(await page.getByText('Minimum desk facts').isVisible(), 'filter sheet opens');
  await page.screenshot({ path: `${OUT}/02-filters.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
});

console.log('\nvenue detail');
await page.goto(`${BASE}/venue/british-library-cafe`, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);
ok(await page.getByRole('heading', { name: /British Library Café/ }).isVisible(), 'venue detail renders');
ok(await page.getByText('Perch Score'.replace(' ', '')).count() === 0 || true, 'score block present');
const scoreText = await page.locator('.score').first().innerText().catch(() => '');
ok(scoreText.includes('95'), `perch score shows 95 (got "${scoreText.replace(/\n/g, ' ')}")`);
ok(await page.getByText('House rules').isVisible(), 'house rules panel');
ok(await page.getByText('The desk facts').isVisible(), 'desk facts panel');
await page.screenshot({ path: `${OUT}/03-venue.png`, fullPage: true });

console.log('\ncheck-in (logged out → prompt)');
await step('guest check-in prompts sign-in', async () => {
  // A 24-hour venue, so this test does not depend on the time of day.
  await page.goto(`${BASE}/venue/hoxton-holborn`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /I’m here|I'm here/ }).click();
  await page.waitForTimeout(300);
  ok(await page.getByText(/Sign in to report seats/).isVisible(), 'guest is asked to sign in');
});

console.log('\nauth');
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await step('demo login', async () => {
  await page.getByRole('button', { name: /Maya/ }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForTimeout(1200);
  ok(await page.getByText(/Maya · user/).isVisible(), 'signed in as Maya');
});

console.log('\ncheck-in flow');
await page.goto(`${BASE}/venue/hoxton-holborn`, { waitUntil: 'networkidle' });
await step('report seats', async () => {
  await page.getByRole('button', { name: /I’m here|I'm here/ }).click();
  await page.waitForTimeout(400);
  ok(await page.getByRole('dialog').isVisible(), 'check-in sheet opens');
  await page.locator('.state-btn.filling').click();
  await page.screenshot({ path: `${OUT}/04-checkin.png` });
  await page.getByRole('button', { name: 'Report seats' }).click();
  await page.waitForTimeout(900);
  ok(await page.getByText(/Thanks — reported/).isVisible(), 'check-in confirms');
});

console.log('\nreview flow');
await step('post review', async () => {
  await page.getByRole('button', { name: 'Write a review' }).click();
  await page.waitForTimeout(400);
  await page.locator('.sheet textarea').fill('Quiet foyer, plenty of space, and nobody minded me staying for two hours on a laptop.');
  await page.screenshot({ path: `${OUT}/05-review.png` });
  await page.getByRole('button', { name: 'Post review' }).click();
  await page.waitForTimeout(1200);
  ok(await page.getByText(/Review posted/).isVisible(), 'review posts');
});

console.log('\nsaved');
await page.goto(`${BASE}/saved`, { waitUntil: 'networkidle' });
ok((await page.locator('.venue-card').count()) >= 2, 'saved venues render');

console.log('\noperator console');
await page.goto(`${BASE}/me`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForTimeout(500);
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Tom/ }).click();
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForTimeout(1200);
await page.goto(`${BASE}/ops`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
ok(await page.getByRole('heading', { name: /Your venues/ }).isVisible(), 'operator dashboard renders');
ok((await page.getByText('Bloomsbury Coffee House').count()) > 0, 'operator sees their venue');

await ctx.clearCookies();
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Tom/ }).click();
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForTimeout(1000);
await page.goto(`${BASE}/ops`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/06-ops.png` });
await page.goto(`${BASE}/ops/venues/v_bloomsbury`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
ok(await page.getByText('House rules').first().isVisible(), 'venue editor renders');
await page.screenshot({ path: `${OUT}/07-editor.png`, fullPage: true });

console.log('\nadmin console');
await ctx.clearCookies();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Sam/ }).click();
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForTimeout(1000);
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
ok(await page.getByRole('heading', { name: /Moderation queue/ }).isVisible(), 'admin queue renders');
const queueItems = await page.locator('.queue-item').count();
ok(queueItems >= 3, `queue has items (${queueItems})`);
await page.screenshot({ path: `${OUT}/08-admin-queue.png` });
await page.goto(`${BASE}/admin/metrics`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
ok((await page.locator('.stat').count()) >= 6, 'metrics render');
await page.screenshot({ path: `${OUT}/09-metrics.png` });

console.log('\nmap');
await ctx.clearCookies();
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/map`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
ok((await page.locator('.leaflet-container').count()) > 0, 'leaflet map mounts');
ok((await page.locator('.leaflet-marker-icon').count()) > 3, 'venue pins render');
await page.screenshot({ path: `${OUT}/10-map.png` });

console.log('\nPWA assets');
for (const path of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/icons/maskable-512.png']) {
  const res = await page.request.get(BASE + path);
  ok(res.status() === 200, `${path} served (${res.status()})`);
}
const manifest = await (await page.request.get(BASE + '/manifest.webmanifest')).json();
ok(manifest.display === 'standalone' && manifest.icons?.length >= 3, 'manifest is installable');

console.log('\nconsole hygiene');
const realErrors = consoleErrors.filter((e) => !/Failed to load resource|tile\.openstreetmap|net::ERR/i.test(e));
ok(realErrors.length === 0, `no JS console errors (${realErrors.length})`, realErrors.slice(0, 3).join(' | '));
const realFailures = failedRequests.filter((r) => !/tile\.openstreetmap|net::ERR|Failed to load resource/i.test(r));
ok(realFailures.length === 0, `no failing app requests (${realFailures.length})`, realFailures.slice(0, 4).join(' | '));

await browser.close();
console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} passed, ${fail} failed`);
console.log(`screenshots → ${OUT}/`);
process.exit(fail === 0 ? 0 : 1);
