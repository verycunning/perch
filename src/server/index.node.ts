// Local runtime: one process serving both the API and the client.
//   npm run dev    → API + Vite middleware (HMR, single port)
//   npm start      → API + prebuilt assets from ./dist
// Uses node:sqlite, so there is no cloud account in the loop for local work.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { nodeDB } from './db.ts';
import { createApp } from './api.ts';

const DEV = process.env.NODE_ENV !== 'production';
const PORT = Number(process.env.PORT ?? (DEV ? 5173 : 8787));
const DB_FILE = process.env.PERCH_DB ?? '.data/perch.db';
const DIST = resolve('dist');

const db = await nodeDB(DB_FILE);

// Self-initialising: a fresh clone gets a seeded database on first run.
const hasSchema = await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='venues'");
if (!hasSchema) {
  console.log('• empty database — applying schema + seed');
  const { readFileSync } = await import('node:fs');
  await db.exec(readFileSync('db/schema.sql', 'utf8'));
  await db.exec(readFileSync('db/seed.sql', 'utf8'));
}
await db.exec('PRAGMA foreign_keys = ON;');

const app = createApp(db);

// ------------------------------------------------------------------ helpers --

async function toRequest(req: IncomingMessage, url: URL): Promise<Request> {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (!v) continue;
    headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  const method = (req.method ?? 'GET').toUpperCase();
  let body: Uint8Array | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    body = new Uint8Array(Buffer.concat(chunks));
  }
  return new Request(url, { method, headers, body } as RequestInit);
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) res.setHeader('set-cookie', cookies);

  if (!response.body) {
    res.end();
    return;
  }
  const buf = Buffer.from(await response.arrayBuffer());
  res.setHeader('content-length', String(buf.length));
  res.end(buf);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, path);
  if (!file.startsWith(DIST)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return true;
  }
  if (!existsSync(file) || path.endsWith('/')) {
    // SPA fallback
    file = join(DIST, 'index.html');
  }
  if (!existsSync(file)) {
    res.statusCode = 404;
    res.end('Not built yet — run `npm run build` first.');
    return true;
  }
  const body = await readFile(file);
  res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
  res.setHeader('cache-control', file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable');
  res.end(body);
  return true;
}

// -------------------------------------------------------------------- vite --

let vite: any = null;
if (DEV) {
  const { createServer: createViteServer } = await import('vite');
  vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
}

// ------------------------------------------------------------------ server --

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  try {
    if (url.pathname.startsWith('/api/')) {
      const response = await app.fetch(await toRequest(req, url));
      await send(res, response);
      return;
    }

    if (DEV && vite) {
      vite.middlewares(req, res, () => {
        res.statusCode = 404;
        res.end('Not found');
      });
      return;
    }

    if (await serveStatic(req, res, url)) return;
  } catch (err) {
    console.error('[server]', err);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: { code: 'INTERNAL', message: 'Server error' } }));
  }
});

server.listen(PORT, () => {
  const mode = DEV ? 'dev (vite middleware)' : 'production (dist/)';
  console.log(`\n  Perch ${mode}`);
  console.log(`  → http://localhost:${PORT}`);
  console.log(`  db: ${DB_FILE}\n`);
});

process.on('SIGINT', () => {
  db.close();
  process.exit(0);
});
