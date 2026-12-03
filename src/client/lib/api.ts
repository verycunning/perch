// API client: thin fetch wrapper + an offline write queue.
// The queue exists because Background Sync is unavailable on iOS Safari, so we
// flush on `online` / `visibilitychange` instead (docs/03 §6.2).

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

type Opts = { method?: string; body?: unknown; signal?: AbortSignal };

export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  const res = await fetch('/api/v1' + path, {
    method: opts.method ?? 'GET',
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
    signal: opts.signal,
  });

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    throw new ApiError(json?.error?.message ?? 'Something went wrong.', res.status, json?.error?.fields);
  }
  return json as T;
}

// ------------------------------------------------------------- write queue --

const QUEUE_KEY = 'perch.queue.v1';

export interface QueuedWrite {
  id: string;
  path: string;
  method: string;
  body: any;
  at: number;
  label: string;
}

function readQueue(): QueuedWrite[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedWrite[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('perch:queue', { detail: items.length }));
}

export function pendingWrites(): QueuedWrite[] {
  return readQueue();
}

export function queuedCount(): number {
  return readQueue().length;
}

/**
 * Submit a write. If the network is gone, keep it and replay later rather than
 * losing what the user typed.
 */
export async function submit<T = any>(path: string, method: string, body: unknown, label: string): Promise<{ queued: true } | T> {
  try {
    return await api<T>(path, { method, body });
  } catch (err) {
    if (err instanceof ApiError) throw err; // a real server response: surface it
    const item: QueuedWrite = {
      id: crypto.randomUUID(),
      path,
      method,
      body,
      at: Date.now(),
      label,
    };
    const q = readQueue();
    q.push(item);
    writeQueue(q);
    return { queued: true };
  }
}

export async function flushQueue(): Promise<number> {
  const q = readQueue();
  if (q.length === 0) return 0;
  const remaining: QueuedWrite[] = [];
  let sent = 0;
  for (const item of q) {
    try {
      await api(item.path, {
        method: item.method,
        body: item.method === 'POST' ? { ...item.body, idempotency_key: item.id } : item.body,
      });
      sent++;
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        // Rejected on its merits — retrying will not help.
        sent++;
      } else {
        remaining.push(item);
      }
    }
  }
  writeQueue(remaining);
  return sent;
}

// -------------------------------------------------------------- analytics ---

export function track(type: string, opts: { venue_id?: string; offer_id?: string; meta?: unknown } = {}) {
  const body = JSON.stringify({ type, ...opts });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/v1/events', new Blob([body], { type: 'application/json' }));
      return;
    }
  } catch {
    /* fall through */
  }
  void api('/events', { method: 'POST', body: { type, ...opts } }).catch(() => {});
}

// ------------------------------------------------------------------ geo ----

export const DEFAULT_CENTER = { lat: 51.5246, lng: -0.134 };

export function getPosition(timeout = 6000): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('no geolocation'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(e),
      { enableHighAccuracy: false, timeout, maximumAge: 5 * 60_000 },
    );
  });
}
