// One command: fresh DB → API suite → fresh DB → real-browser suite.
//   npm run verify
import { spawn, execFileSync } from 'node:child_process';

const PORT = process.env.PORT ?? '8791';
const BASE = `http://localhost:${PORT}`;

const reset = () => execFileSync('node', ['scripts/db-reset.mjs'], { stdio: 'pipe' });

async function waitForHealth(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/v1/health`);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not start');
}

async function withServer(fn) {
  reset();
  // Fresh seat reports so UI assertions don't depend on the time of day.
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/refresh-live.mjs'], { stdio: 'pipe' });
  const srv = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.node.ts'], {
    env: { ...process.env, NODE_ENV: 'production', PORT },
    stdio: 'ignore',
  });
  try {
    await waitForHealth();
    await fn();
  } finally {
    srv.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 400));
  }
}

const run = (script) => {
  execFileSync('node', [script], { stdio: 'inherit', env: { ...process.env, BASE } });
};

try {
  console.log('\n══ API suite ══');
  await withServer(() => run('scripts/smoke.mjs'));

  console.log('\n══ Browser suite ══');
  await withServer(() => run('scripts/browser-check.mjs'));

  console.log('\n✅ All checks passed\n');
} catch {
  console.log('\n❌ Verification failed\n');
  process.exit(1);
}
