// Small HTTP/validation helpers. No zod: ~80 lines instead of a dependency, and
// the error envelope is exactly what docs/03 §3 specifies.
export class ValidationError extends Error {
  fields: Record<string, string>;
  constructor(fields: Record<string, string>) {
    super('Validation failed');
    this.fields = fields;
  }
}

export class HttpError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (m: string, f?: Record<string, string>) => new HttpError(422, 'VALIDATION_FAILED', m, f);
export const unauth = (m = 'Sign in to do that.') => new HttpError(401, 'UNAUTHENTICATED', m);
export const forbidden = (m = 'You do not have access to that.') => new HttpError(403, 'FORBIDDEN', m);
export const notFound = (m = 'Not found.') => new HttpError(404, 'NOT_FOUND', m);
export const conflict = (m: string) => new HttpError(409, 'CONFLICT', m);
export const rateLimited = (m: string) => new HttpError(429, 'RATE_LIMITED', m);

export function vStr(
  v: unknown,
  field: string,
  { min = 1, max = 2000 }: { min?: number; max?: number } = {},
): string {
  if (typeof v !== 'string') throw new ValidationError({ [field]: 'Required.' });
  const t = v.trim();
  if (t.length < min) throw new ValidationError({ [field]: `Must be at least ${min} characters.` });
  if (t.length > max) throw new ValidationError({ [field]: `Must be at most ${max} characters.` });
  return t;
}

export function vInt(
  v: unknown,
  field: string,
  { min = 0, max = 1_000_000 }: { min?: number; max?: number } = {},
): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new ValidationError({ [field]: 'Must be a number.' });
  const i = Math.round(n);
  if (i < min || i > max) throw new ValidationError({ [field]: `Must be between ${min} and ${max}.` });
  return i;
}

export function vOneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T {
  if (typeof v !== 'string' || !allowed.includes(v as T)) {
    throw new ValidationError({ [field]: `Must be one of: ${allowed.join(', ')}.` });
  }
  return v as T;
}

export function vEmail(v: unknown): string {
  const s = vStr(v, 'email', { min: 5, max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new ValidationError({ email: 'Enter a valid email address.' });
  return s;
}

export function vBool(v: unknown): 0 | 1 {
  if (v === true || v === 1 || v === '1' || v === 'true') return 1;
  if (v === false || v === 0 || v === '0' || v === 'false' || v === null || v === undefined) return 0;
  return 0;
}

/** Strip control chars and collapse whitespace — do not let junk into the DB. */
export function clean(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const nowSql = () => "strftime('%Y-%m-%d %H:%M:%f','now')";

export const uid = (prefix = '') => prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

// ------------------------------------------------------------------ limits --

/**
 * In-process rate limiter: correct for a single node/isolate demo, not shared
 * across Worker instances. Swapping in Cloudflare's Rate Limiting binding or KV
 * is a one-function change (documented in docs/03 §4).
 */
const buckets = new Map<string, number[]>();

export function limit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear(); // crude memory guard
  return true;
}

export function clientKey(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

// ------------------------------------------------------------------ cookies --

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function isHttps(url: string, headers: Headers): boolean {
  if (url.startsWith('https://')) return true;
  return headers.get('x-forwarded-proto') === 'https';
}
