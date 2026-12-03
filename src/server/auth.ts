// Sessions + passwords. Opaque tokens, only the SHA-256 of the token is stored,
// PBKDF2-SHA256 via WebCrypto so the same code runs in Node and Workers.
import type { DB } from './db.ts';
import { readCookie, uid } from './util.ts';

const ITERATIONS = 210_000;
const COOKIE = 'perch_session';
const TTL_DAYS = 30;

const enc = new TextEncoder();

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function sha256Hex(input: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(input));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(bits)}`;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return new Uint8Array(bits);
}

/** Constant-time-ish comparison (avoids the obvious early-exit). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = unb64(parts[2]);
  const expected = parts[3];
  const got = await pbkdf2(password, salt, iterations);
  return safeEqual(b64(got), expected);
}

export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'operator' | 'admin';
  created_at: string;
}

export function sessionCookie(token: string, secure: boolean): string {
  const bits = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${TTL_DAYS * 24 * 60 * 60}`,
  ];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

export function clearCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function createSession(db: DB, userId: string, ua?: string | null): Promise<string> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const id = await sha256Hex(token);
  await db.run(
    `INSERT INTO sessions (id, user_id, expires_at, user_agent)
     VALUES (?, ?, datetime('now', '+${TTL_DAYS} days'), ?)`,
    [id, userId, ua ?? null],
  );
  return token;
}

export async function destroySession(db: DB, token: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE id = ?', [await sha256Hex(token)]);
}

export async function currentUser(
  db: DB,
  cookieHeader: string | null | undefined,
): Promise<SessionUser | null> {
  const token = readCookie(cookieHeader, COOKIE);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await db.get<SessionUser>(
    `SELECT u.id, u.email, u.display_name, u.role, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > datetime('now') AND u.status = 'active'`,
    [id],
  );
  return row ?? null;
}

export async function requireUser(db: DB, cookieHeader: string | null | undefined): Promise<SessionUser> {
  const u = await currentUser(db, cookieHeader);
  if (!u) {
    const { unauth } = await import('./util.ts');
    throw unauth();
  }
  return u;
}

export const newUserId = () => uid('u_');
