import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useToast, Empty, Sheet, Spinner, StatusBadge, Toggle } from '../components/ui';
import { ConsoleShell, type NavItem } from '../components/ConsoleShell';
import { dayLabel } from '../lib/format';

const NAV: NavItem[] = [
  { to: '/admin', label: 'Queue', end: true, icon: 'check' },
  { to: '/admin/venues', label: 'Venues', icon: 'pin' },
  { to: '/admin/users', label: 'Users', icon: 'user' },
  { to: '/admin/config', label: 'Config', icon: 'refresh' },
  { to: '/admin/metrics', label: 'Metrics & audit', icon: 'arrow' },
];

type Pending = { title: string; needsReason: boolean; run: (reason: string) => Promise<void> } | null;

function ReasonSheet({ pending, onClose }: { pending: Pending; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <Sheet open={!!pending} onClose={onClose} title={pending?.title ?? ''} subtitle={pending?.needsReason ? 'A reason is required and is shown to the submitter.' : undefined}>
      {pending?.needsReason && (
        <div className="field">
          <span className="label">Reason</span>
          <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Be specific — this is what the other side will read." />
        </div>
      )}
      <div className="row g8">
        <button className="btn grow" onClick={onClose}>Cancel</button>
        <button
          className="btn primary grow"
          disabled={pending?.needsReason && reason.trim().length < 4}
          onClick={() => { void pending?.run(reason.trim()); onClose(); }}
        >
          Confirm
        </button>
      </div>
    </Sheet>
  );
}

// -------------------------------------------------------------------- queue --

export function AdminQueue() {
  const [items, setItems] = useState<any[] | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<{ items: any[] }>('/admin/queue').then((r) => setItems(r.items)).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  const act = async (url: string, body: unknown) => {
    try {
      await api(url, { method: 'POST', body });
      toast.push('Done.', { tone: 'ok' });
      load();
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Action failed.');
    }
  };

  return (
    <ConsoleShell
      nav={NAV}
      title="Moderation queue"
      subtitle="Oldest first, most-reported first. Every action is written to the audit log."
      actions={<button className="btn sm" onClick={load}>Refresh</button>}
    >
      {items === null ? <Spinner dark /> : items.length === 0 ? (
        <div className="panel"><Empty icon="✓" title="Queue clear">Nothing is waiting for you. That is a good sign, not a bug.</Empty></div>
      ) : (
        items.map((it) => (
          <div className={`queue-item${it.report_count > 0 ? ' flagged' : ''}`} key={`${it.item_type}-${it.subject_id}`}>
            <div className="queue-meta">
              <span className="badge" style={{ color: '#4338ca' }}>{it.item_type}</span>
              {it.report_count > 0 && <span className="badge" style={{ color: '#b91c1c' }}>{it.report_count} reports</span>}
              <span>{it.submitted_at ? dayLabel(it.submitted_at) : ''}</span>
              {it.actor_email && <span>· {it.actor_email}</span>}
            </div>
            <div className="strong">{it.title}</div>
            {it.excerpt && <p className="small muted">{String(it.excerpt).slice(0, 240)}</p>}

            <div className="row g8 wrap">
              {it.item_type === 'venue' && (
                <>
                  <button className="btn primary sm" onClick={() => act(`/admin/venues/${it.subject_id}/transition`, { action: 'approve' })}>Approve</button>
                  <button className="btn danger sm" onClick={() => setPending({ title: `Reject “${it.title}”`, needsReason: true, run: (reason) => act(`/admin/venues/${it.subject_id}/transition`, { action: 'reject', reason }) })}>Reject</button>
                  <Link className="btn sm" to={`/venue/${it.venue_id}`}>Preview</Link>
                </>
              )}
              {it.item_type === 'claim' && (
                <>
                  <button className="btn primary sm" onClick={() => act(`/admin/claims/${it.subject_id}/transition`, { action: 'approve' })}>Approve claim</button>
                  <button className="btn danger sm" onClick={() => setPending({ title: 'Reject claim', needsReason: true, run: (reason) => act(`/admin/claims/${it.subject_id}/transition`, { action: 'reject', reason }) })}>Reject</button>
                </>
              )}
              {it.item_type === 'review' && (
                <>
                  <button className="btn danger sm" onClick={() => setPending({ title: 'Hide this review', needsReason: true, run: (reason) => act(`/admin/reviews/${it.subject_id}/transition`, { action: 'hide', reason }) })}>Hide</button>
                  <button className="btn sm" onClick={() => act(`/admin/reviews/${it.subject_id}/transition`, { action: 'restore', reason: 'reports dismissed by moderator' })}>Keep</button>
                </>
              )}
              {it.item_type === 'offer' && (
                <>
                  <button className="btn primary sm" onClick={() => act(`/admin/offers/${it.subject_id}/transition`, { action: 'approve' })}>Approve ad</button>
                  <button className="btn danger sm" onClick={() => setPending({ title: 'Reject sponsored offer', needsReason: true, run: (reason) => act(`/admin/offers/${it.subject_id}/transition`, { action: 'reject', reason }) })}>Reject</button>
                </>
              )}
            </div>
          </div>
        ))
      )}
      <ReasonSheet pending={pending} onClose={() => setPending(null)} />
    </ConsoleShell>
  );
}

// ------------------------------------------------------------------- venues --

export function AdminVenues() {
  const [items, setItems] = useState<any[] | null>(null);
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api<{ items: any[] }>(`/admin/venues${status ? `?status=${status}` : ''}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [status]);
  useEffect(load, [load]);

  const act = async (url: string, body: unknown) => {
    try {
      await api(url, { method: 'POST', body });
      toast.push('Updated.', { tone: 'ok' });
      load();
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Action failed.');
    }
  };

  return (
    <ConsoleShell
      nav={NAV}
      title="Venues"
      subtitle={`${items?.length ?? 0} listings`}
      actions={
        <select className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['published', 'pending', 'draft', 'rejected', 'suspended', 'archived'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      }
    >
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>Venue</th><th>Status</th><th>Verified</th><th>Created</th><th /></tr></thead>
          <tbody>
            {(items ?? []).map((v) => (
              <tr key={v.id}>
                <td>
                  <div className="strong">{v.name}</div>
                  <div className="tiny muted">{v.category} · {v.postcode}</div>
                </td>
                <td><StatusBadge status={v.status} /></td>
                <td>{v.verified ? <span className="badge verified">verified</span> : <span className="tiny muted">—</span>}</td>
                <td className="tiny muted">{dayLabel(v.created_at)}</td>
                <td>
                  <div className="row g4" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    {v.status !== 'published' && <button className="btn sm" onClick={() => act(`/admin/venues/${v.id}/transition`, { action: 'approve' })}>Approve</button>}
                    {v.status === 'published' && <button className="btn sm" onClick={() => act(`/admin/venues/${v.id}/transition`, { action: 'suspend', reason: 'suspended from admin table' })}>Suspend</button>}
                    <button className="btn sm" onClick={() => act(`/admin/venues/${v.id}/verify`, { verified: !v.verified })}>{v.verified ? 'Unverify' : 'Verify'}</button>
                    <Link className="btn sm" to={`/venue/${v.slug}`}>View</Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items?.length === 0 && <p className="small muted" style={{ padding: 16 }}>No venues with that status.</p>}
      </div>
      <ReasonSheet pending={pending} onClose={() => setPending(null)} />
    </ConsoleShell>
  );
}

// -------------------------------------------------------------------- users --

export function AdminUsers() {
  const [items, setItems] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const toast = useToast();

  const load = useCallback(() => {
    api<{ items: any[] }>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [q]);
  useEffect(load, [load]);

  const patch = async (id: string, body: unknown) => {
    try {
      await api(`/admin/users/${id}`, { method: 'PATCH', body });
      toast.push('User updated.', { tone: 'ok' });
      load();
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Action failed.');
    }
  };

  return (
    <ConsoleShell
      nav={NAV}
      title="Users"
      subtitle="Roles are additive: an admin can also act as an operator."
      actions={<input className="input" style={{ width: 220 }} placeholder="Search email or name" value={q} onChange={(e) => setQ(e.target.value)} />}
    >
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Reviews</th><th>Joined</th></tr></thead>
          <tbody>
            {(items ?? []).map((u) => (
              <tr key={u.id}>
                <td><div className="strong">{u.display_name}</div><div className="tiny muted">{u.email}</div></td>
                <td>
                  <select className="select" style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }} value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}>
                    {['user', 'operator', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                <td>
                  <button className={'badge' + (u.status === 'suspended' ? '' : ' ')} style={{ color: u.status === 'suspended' ? '#b91c1c' : '#15803d', background: 'none', cursor: 'pointer' }}
                    onClick={() => patch(u.id, { status: u.status === 'suspended' ? 'active' : 'suspended' })}>
                    {u.status}
                  </button>
                </td>
                <td className="mono">{u.review_count}</td>
                <td className="tiny muted">{dayLabel(u.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ConsoleShell>
  );
}

// ------------------------------------------------------------------- config --

export function AdminConfig() {
  const [items, setItems] = useState<any[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api<{ items: any[] }>('/admin/config').then((r) => {
      setItems(r.items);
      setDraft(Object.fromEntries(r.items.map((i) => [i.key, i.value])));
    });
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      await api('/admin/config', { method: 'PUT', body: draft });
      toast.push('Configuration saved.', { tone: 'ok' });
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConsoleShell
      nav={NAV}
      title="Configuration"
      subtitle="Operational knobs. Changes are audited and take effect immediately."
      actions={<button className="btn primary sm" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Save'}</button>}
    >
      <div className="panel">
        {items === null ? <Spinner dark /> : items.map((i) => (
          <div className="seg-row" key={i.key}>
            <div>
              <div className="name" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>{i.key}</div>
              <div className="tiny muted">default {i.type}</div>
            </div>
            {i.type === 'bool' ? (
              <Toggle
                checked={draft[i.key] !== 'false'}
                onChange={(v) => setDraft((d) => ({ ...d, [i.key]: v ? 'true' : 'false' }))}
                label={draft[i.key] !== 'false' ? 'on' : 'off'}
              />
            ) : (
              <input
                className="input" style={{ width: 110, textAlign: 'right' }}
                value={draft[i.key] ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, [i.key]: e.target.value }))}
              />
            )}
          </div>
        ))}
      </div>

      <div className="banner info mt16">
        <b>ads_enabled</b> is the kill switch: turning it off removes every sponsored slot platform-wide, immediately.
      </div>
    </ConsoleShell>
  );
}

// ------------------------------------------------------------------ metrics --

export function AdminMetrics() {
  const [metrics, setMetrics] = useState<any>(null);
  const [audit, setAudit] = useState<any[] | null>(null);

  useEffect(() => {
    api<{ metrics: any }>('/admin/metrics').then((r) => setMetrics(r.metrics)).catch(() => {});
    api<{ items: any[] }>('/admin/audit').then((r) => setAudit(r.items)).catch(() => setAudit([]));
  }, []);

  const m = metrics ?? {};
  return (
    <ConsoleShell nav={NAV} title="Metrics & audit" subtitle="The numbers that tell you whether the marketplace is healthy.">
      <div className="statgrid">
        <div className="stat"><div className="n">{m.published_venues ?? '—'}</div><div className="l">Published venues</div></div>
        <div className="stat"><div className="n">{m.checkins_24h ?? '—'}</div><div className="l">Check-ins · 24h</div></div>
        <div className="stat"><div className="n">{m.reviews_7d ?? '—'}</div><div className="l">Reviews · 7d</div></div>
        <div className="stat"><div className="n">{m.users ?? '—'}</div><div className="l">Active users</div></div>
        <div className="stat"><div className="n">{m.open_reports ?? '—'}</div><div className="l">Open reports</div></div>
        <div className="stat"><div className="n">{m.active_offers ?? '—'}</div><div className="l">Active offers</div></div>
      </div>

      <div className="panel mt16">
        <div className="panel-title">Recent privileged actions</div>
        {audit === null ? <Spinner dark /> : audit.length === 0 ? <p className="small muted">No actions yet.</p> : (
          <table className="table">
            <thead><tr><th>Action</th><th>Target</th><th>By</th><th>When</th></tr></thead>
            <tbody>
              {audit.slice(0, 25).map((a) => (
                <tr key={a.id}>
                  <td className="strong">{a.action}</td>
                  <td className="tiny muted">{a.subject_type} · {a.subject_id}</td>
                  <td className="tiny muted">{a.actor_email ?? 'system'}</td>
                  <td className="tiny muted">{dayLabel(a.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </ConsoleShell>
  );
}
