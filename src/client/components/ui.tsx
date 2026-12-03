import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// --------------------------------------------------------------------- icons --

export type IconName =
  | 'search' | 'pin' | 'bookmark' | 'user' | 'map' | 'check' | 'x' | 'chevron'
  | 'plus' | 'arrow' | 'clock' | 'wifi' | 'bolt' | 'volume' | 'smile' | 'refresh';

const PATHS: Record<IconName, string> = {
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35',
  pin: 'M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z M12 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  bookmark: 'M6 4h12v17l-6-4.5L6 21V4Z',
  user: 'M20 21a8 8 0 1 0-16 0 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  map: 'M9 4 3 6v15l6-2 6 2 6-2V4l-6 2-6-2Z M9 4v15 M15 6v15',
  check: 'm4 12 5 5L20 6',
  x: 'M6 6l12 12M18 6 6 18',
  chevron: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2',
  wifi: 'M2 8.82a15 15 0 0 1 20 0 M5 12.86a10 10 0 0 1 14 0 M8.5 16.43a5 5 0 0 1 7 0 M12 20h.01',
  bolt: 'M13 2 4 14h6l-1 8 9-12h-6l1-8Z',
  volume: 'M11 5 6 9H2v6h4l5 4V5Z M15.5 8.5a5 5 0 0 1 0 7 M18.5 5.5a9 9 0 0 1 0 13',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M8 14s1.5 2 4 2 4-2 4-2 M9 9h.01 M15 9h.01',
  refresh: 'M21 12a9 9 0 1 1-3-6.7 M21 3v6h-6',
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------------------------------------------------------------- toasts ----

type Toast = { id: string; msg: string; action?: { label: string; run: () => void }; tone?: 'ok' | 'error' };

const ToastCtx = createContext<{ push: (msg: string, opts?: { action?: Toast['action']; tone?: 'ok' | 'error' }) => void }>({
  push: () => {},
});

export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, opts?: { action?: Toast['action']; tone?: 'ok' | 'error' }) => {
    const id = Math.random().toString(36).slice(2);
    setItems((prev) => [...prev, { id, msg, ...opts }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), opts?.action ? 6000 : 3800);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="toast">
            <span className={t.tone === 'ok' ? 'ok' : ''}>{t.tone === 'ok' ? '✓' : ''}</span>
            <span className="grow">{t.msg}</span>
            {t.action && (
              <button onClick={() => { t.action!.run(); setItems((p) => p.filter((x) => x.id !== t.id)); }}>
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ sheet ---

export function Sheet({
  open, onClose, title, subtitle, children,
}: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="sheet-grab" />
        <div className="sheet-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="small muted mt8">{subtitle}</p>}
          </div>
          <button className="sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- primitives --

export function Bars({ value, max = 5 }: { value: number | null; max?: number }) {
  return (
    <span className="bars" aria-label={value == null ? 'not rated' : `${value} out of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={'bar' + (value != null && i < Math.round(value) ? ' on' : '')} />
      ))}
    </span>
  );
}

export function LivePill({ state, small }: { state: string; small?: boolean }) {
  const map: Record<string, { cls: string; label: string }> = {
    seats_free: { cls: 'free', label: 'Seats free' },
    filling_up: { cls: 'filling', label: 'Filling up' },
    no_seats: { cls: 'full', label: 'No seats' },
    unknown: { cls: 'unknown', label: 'No reports' },
  };
  const s = map[state] ?? map.unknown;
  return (
    <span className={`pill ${s.cls}`} style={small ? { fontSize: 10.5, padding: '3px 7px' } : undefined}>
      <span className="dot" />
      {s.label}
    </span>
  );
}

export function Spinner({ dark }: { dark?: boolean }) {
  return <span className={'spinner' + (dark ? ' dark' : '')} aria-label="Loading" />;
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <span className="ico" aria-hidden="true">{icon}</span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function SkeletonCards({ n = 3 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card" style={{ padding: 13, display: 'grid', gridTemplateColumns: '54px 1fr', gap: 12 }}>
          <div className="skeleton" style={{ width: 54, height: 54 }} />
          <div style={{ display: 'grid', gap: 7 }}>
            <div className="skeleton" style={{ width: '55%', height: 13 }} />
            <div className="skeleton" style={{ width: '35%', height: 11 }} />
            <div className="skeleton" style={{ width: '70%', height: 18, borderRadius: 999 }} />
          </div>
        </div>
      ))}
    </>
  );
}

export function Segmented({
  value, onChange, labels = ['1', '2', '3', '4', '5'], name,
}: {
  value: number | null; onChange: (v: number) => void; labels?: string[]; name: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={name}>
      {labels.map((label, i) => {
        const v = i + 1;
        return (
          <button
            key={v} type="button" role="radio" aria-checked={value === v}
            className={'seg-btn' + (value === v ? ' on' : '')}
            onClick={() => onChange(v)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') onChange(Math.min(5, (value ?? 0) + 1));
              if (e.key === 'ArrowLeft') onChange(Math.max(1, (value ?? 1) - 1));
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({
  label, hint, error, children,
}: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <span className="label">{label}</span>
      {children}
      {error ? <div className="error-text">{error}</div> : hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      <span className="small">{label}</span>
    </label>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    published: '#15803d', pending: '#b45309', draft: '#475569',
    rejected: '#b91c1c', suspended: '#b91c1c', archived: '#475569',
    active: '#15803d', paused: '#b45309', pending_review: '#b45309', expired: '#475569',
  };
  return (
    <span className="badge" style={{ color: colors[status] ?? '#475569' }}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
