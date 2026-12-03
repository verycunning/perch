// Cloudflare Workers entry. Same app, D1 instead of node:sqlite, static assets
// served by the Workers Assets binding.
import { createApp } from './api.ts';
import { d1DB, type D1DatabaseLike } from './db.ts';

export interface Env {
  DB: D1DatabaseLike;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// One app per isolate, rebuilt only if the binding changes.
let cached: { app: ReturnType<typeof createApp>; db: D1DatabaseLike } | null = null;

function appFor(env: Env) {
  if (!cached || cached.db !== env.DB) {
    cached = { app: createApp(d1DB(env.DB)), db: env.DB };
  }
  return cached.app;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return appFor(env).fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}
