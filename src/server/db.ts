// One tiny DB interface, two implementations: node:sqlite (local) and D1 (edge).
// Both are SQLite, so the SQL in api.ts is identical in both runtimes.
export type Params = (string | number | null)[];

export interface DB {
  all<T = any>(sql: string, params?: Params): Promise<T[]>;
  get<T = any>(sql: string, params?: Params): Promise<T | null>;
  run(sql: string, params?: Params): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
}

/** Local development / demo: a real SQLite file, no cloud account needed. */
export async function nodeDB(path: string): Promise<DB & { close(): void }> {
  // node:sqlite is built in from Node 22.5. Fail with advice instead of a stack trace.
  let DatabaseSync: any;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    throw new Error(
      `This Node (${process.version}) has no built-in node:sqlite.\n` +
        'Perch needs Node 22.5 or newer for local development — run `nvm use` (see .nvmrc),\n' +
        'or point it at a Cloudflare D1 database instead with `wrangler dev`.',
    );
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return {
    async all(sql, params = []) {
      return db.prepare(sql).all(...params) as any[];
    },
    async get(sql, params = []) {
      return (db.prepare(sql).get(...params) as any) ?? null;
    },
    async run(sql, params = []) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes ?? 0) };
    },
    async exec(sql) {
      db.exec(sql);
    },
    close() {
      db.close();
    },
  };
}

/** Minimal shape of the Cloudflare D1 binding (avoids pulling in workers-types). */
export interface D1DatabaseLike {
  prepare(sql: string): {
    bind(...params: any[]): {
      all<T = any>(): Promise<{ results: T[] }>;
      first<T = any>(): Promise<T | null>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
  exec(sql: string): Promise<unknown>;
}

export function d1DB(d1: D1DatabaseLike): DB {
  return {
    async all(sql, params = []) {
      return (await d1.prepare(sql).bind(...params).all<any>()).results ?? [];
    },
    async get(sql, params = []) {
      return (await d1.prepare(sql).bind(...params).first<any>()) ?? null;
    },
    async run(sql, params = []) {
      const r = await d1.prepare(sql).bind(...params).run();
      return { changes: Number(r.meta?.changes ?? 0) };
    },
    async exec(sql) {
      await d1.exec(sql);
    },
  };
}
