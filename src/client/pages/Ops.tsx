import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Offer, Venue } from '../../shared/types.ts';
import { CATEGORIES } from '../../shared/types.ts';
import { api, ApiError } from '../lib/api';
import { useLocation } from '../lib/session';
import { useToast, Empty, Icon, LivePill, Sheet, Spinner, StatusBadge, Toggle } from '../components/ui';
import { ConsoleShell, type NavItem } from '../components/ConsoleShell';
import { dayLabel, stars, WEEK, todayKey } from '../lib/format';

const NAV: NavItem[] = [
  { to: '/ops', label: 'Overview', icon: 'map', end: true },
  { to: '/ops/offers', label: 'Offers & ads', icon: 'plus' },
  { to: '/ops/reviews', label: 'Reviews', icon: 'check' },
];

interface OpsData {
  venues: Venue[];
  stats: { venue_id: string; views: number; checkins: number; saves: number; directions: number }[];
}

function useOps() {
  const [data, setData] = useState<OpsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<OpsData>('/operator/venues')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  return { data, setData, error };
}

// ------------------------------------------------------------------ overview --

export function OpsHome() {
  const { data, error } = useOps();
  const { place } = useLocation();
  const [addOpen, setAddOpen] = useState(false);

  const totals = useMemo(() => {
    const s = data?.stats ?? [];
    return {
      views: s.reduce((a, b) => a + b.views, 0),
      checkins: s.reduce((a, b) => a + b.checkins, 0),
      saves: s.reduce((a, b) => a + b.saves, 0),
      directions: s.reduce((a, b) => a + b.directions, 0),
    };
  }, [data]);

  return (
    <ConsoleShell
      nav={NAV}
      title="Your venues"
      subtitle="Live status, listing quality and the numbers that matter."
      actions={<button className="btn primary sm" onClick={() => setAddOpen(true)}><Icon name="plus" size={15} /> Add a venue</button>}
    >
      {error && <div className="banner error">{error}</div>}
      {!data ? <Spinner dark /> : (
        <>
          <div className="statgrid">
            <div className="stat"><div className="n">{totals.views}</div><div className="l">Views · 30d</div></div>
            <div className="stat"><div className="n">{totals.checkins}</div><div className="l">Check-ins · 30d</div></div>
            <div className="stat"><div className="n">{totals.saves}</div><div className="l">Saves</div></div>
            <div className="stat"><div className="n">{totals.directions}</div><div className="l">Directions · 30d</div></div>
          </div>

          {data.venues.length === 0 ? (
            <div className="panel mt16">
              <Empty icon="🏪" title="No venues yet">
                Claim a venue you already run, or add a new one. Claims are checked by a human — usually within a day.
              </Empty>
            </div>
          ) : (
            <div className="mt16">
              {data.venues.map((v) => {
                const s = data.stats.find((x) => x.venue_id === v.id);
                return (
                  <div className="panel mb12" key={v.id}>
                    <div className="between wrap g8">
                      <div className="row g8">
                        <Link to={`/venue/${v.slug}`} className="strong">{v.name}</Link>
                        <StatusBadge status={v.status} />
                        {v.status === 'published' && (
                          v.hours_known && !v.open_now
                            ? <span className="pill closed" style={{ fontSize: 10.5, padding: '3px 7px' }}><span className="dot" />Closed</span>
                            : <LivePill state={v.live.state} small />
                        )}
                      </div>
                      <Link to={`/ops/venues/${v.id}`} className="btn sm">Edit listing</Link>
                    </div>
                    <div className="row g16 wrap mt12 small muted">
                      <span>{s?.views ?? 0} views</span>
                      <span>{s?.checkins ?? 0} check-ins</span>
                      <span>{s?.saves ?? 0} saves</span>
                      <span>{Math.round((v as any).completeness * 100)}% complete</span>
                    </div>
                    {v.status === 'pending' && <div className="banner info mt12">Awaiting review — usually within 24 hours. You can keep editing.</div>}
                    {v.status === 'suspended' && <div className="banner error mt12">Suspended. Check your email for the reason, then update the listing.</div>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <AddVenueSheet open={addOpen} onClose={() => setAddOpen(false)} lat={place.lat} lng={place.lng} />
    </ConsoleShell>
  );
}

function AddVenueSheet({ open, onClose, lat, lng }: { open: boolean; onClose: () => void; lat: number; lng: number }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'new' | 'claim'>('new');
  const [venues, setVenues] = useState<Venue[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ name: '', category: 'cafe', address_line1: '', city: 'London', postcode: '', claim_venue_id: '', evidence: '' });

  useEffect(() => {
    if (mode !== 'claim') return;
    api<{ items: Venue[] }>('/venues?lat=51.5246&lng=-0.134&radius=10000&limit=50')
      .then((r) => setVenues(r.items))
      .catch(() => setVenues([]));
  }, [mode]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'claim') {
        await api('/operator/venues', { method: 'POST', body: { claim_venue_id: f.claim_venue_id, evidence: f.evidence } });
        toast.push('Claim sent. We check ownership by hand — usually within a day.', { tone: 'ok' });
      } else {
        const r = await api<{ venue: { id: string } }>('/operator/venues', {
          method: 'POST',
          body: { ...f, lat, lng },
        });
        toast.push('Listing created. Add the detail, then it goes for review.', { tone: 'ok' });
        navigate(`/ops/venues/${r.venue.id}`);
      }
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add a venue" subtitle="Claim somewhere you already run, or create a new listing.">
      <div className="row g8 mb16">
        <button className={'chip' + (mode === 'new' ? ' on' : '')} onClick={() => setMode('new')}>New listing</button>
        <button className={'chip' + (mode === 'claim' ? ' on' : '')} onClick={() => setMode('claim')}>Claim existing</button>
      </div>

      {mode === 'claim' ? (
        <>
          <div className="field">
            <span className="label">Which venue do you manage?</span>
            <select className="select" value={f.claim_venue_id} onChange={(e) => setF({ ...f, claim_venue_id: e.target.value })}>
              <option value="">Choose…</option>
              {venues.map((v) => <option key={v.id} value={v.id}>{v.name} — {v.postcode}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="label">How can we verify you? (optional)</span>
            <textarea className="textarea" value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} placeholder="e.g. I’m the duty manager; our email domain matches the venue website." />
          </div>
        </>
      ) : (
        <>
          <div className="field">
            <span className="label">Name</span>
            <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="The Reading Room Café" />
          </div>
          <div className="field">
            <span className="label">Category</span>
            <select className="select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="label">Address</span>
            <input className="input" value={f.address_line1} onChange={(e) => setF({ ...f, address_line1: e.target.value })} placeholder="12 Example Street" />
          </div>
          <div className="row g8">
            <div className="field grow">
              <span className="label">City</span>
              <input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
            </div>
            <div className="field grow">
              <span className="label">Postcode</span>
              <input className="input" value={f.postcode} onChange={(e) => setF({ ...f, postcode: e.target.value })} placeholder="WC1H 9RE" />
            </div>
          </div>
          <p className="hint">
            The pin goes at {lat.toFixed(4)}, {lng.toFixed(4)} (your current search area). You can refine the address later.
          </p>
        </>
      )}

      {error && <div className="banner error">{error}</div>}
      <button className="btn primary block mt12" onClick={save} disabled={busy || (mode === 'new' ? !f.name || !f.address_line1 || !f.postcode : !f.claim_venue_id)}>
        {busy ? <Spinner /> : mode === 'new' ? 'Create listing' : 'Send claim'}
      </button>
    </Sheet>
  );
}

// ------------------------------------------------------------------- editor --

export function OpsVenue() {
  const { id } = useParams();
  const { data, error } = useOps();
  const toast = useToast();
  const [form, setForm] = useState<any>(null);
  const [hours, setHours] = useState<Record<string, [string, string][]>>({});
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});

  const venue = data?.venues.find((v) => v.id === id);

  useEffect(() => {
    if (!venue || form) return;
    setForm({ ...venue });
    try { setHours(JSON.parse(venue.opening_hours || '{}')); } catch { setHours({}); }
  }, [venue, form]);

  if (error) return <ConsoleShell nav={NAV} title="Listing"><div className="banner error">{error}</div></ConsoleShell>;
  if (!venue || !form) return <ConsoleShell nav={NAV} title="Listing"><Spinner dark /></ConsoleShell>;

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true);
    setFields({});
    try {
      await api(`/operator/venues/${venue.id}`, {
        method: 'PATCH',
        body: {
          name: form.name, category: form.category, description: form.description, seat_tip: form.seat_tip,
          address_line1: form.address_line1, city: form.city, postcode: form.postcode,
          price_note: form.price_note, buy_in_required: !!form.buy_in_required,
          min_spend_gbp: form.min_spend_gbp === '' ? null : Number(form.min_spend_gbp),
          total_seats: form.total_seats === '' ? null : Number(form.total_seats),
          desk_seats: form.desk_seats === '' ? null : Number(form.desk_seats),
          time_limit_minutes: form.time_limit_minutes === '' ? null : Number(form.time_limit_minutes),
          wifi: Number(form.wifi), power: Number(form.power), quiet: Number(form.quiet), welcome: Number(form.welcome),
          step_free: !!form.step_free, accessible_toilet: !!form.accessible_toilet, has_toilets: !!form.has_toilets,
          website: form.website,
          opening_hours: JSON.stringify(hours),
        },
      });
      toast.push('Listing updated.', { tone: 'ok' });
    } catch (e) {
      if (e instanceof ApiError) { setFields(e.fields ?? {}); toast.push(e.message); }
      else toast.push('Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const dayRow = (key: string, label: string) => {
    const range = hours[key]?.[0];
    const setDay = (open: string, close: string) => {
      setHours((h) => {
        const next = { ...h };
        if (!open || !close) delete next[key];
        else next[key] = [[open, close]];
        return next;
      });
    };
    return (
      <div className="kv" key={key} style={{ alignItems: 'center' }}>
        <span className="k" style={{ width: 84 }}>{label}</span>
        <span className="row g4 right">
          <input className="input" type="time" style={{ width: 118, padding: '6px 8px' }} value={range?.[0] ?? ''} onChange={(e) => setDay(e.target.value, range?.[1] ?? '')} aria-label={`${label} opens`} />
          <span className="muted tiny">to</span>
          <input className="input" type="time" style={{ width: 118, padding: '6px 8px' }} value={range?.[1] ?? ''} onChange={(e) => setDay(range?.[0] ?? '', e.target.value)} aria-label={`${label} closes`} />
          <button className="btn sm" onClick={() => setDay('', '')} disabled={!range}>Closed</button>
        </span>
      </div>
    );
  };

  return (
    <ConsoleShell
      nav={NAV}
      title={venue.name}
      subtitle={`${venue.address_line1}, ${venue.postcode}`}
      actions={<>
        <StatusBadge status={venue.status} />
        <Link to={`/venue/${venue.slug}`} className="btn sm">View public page</Link>
        <button className="btn primary sm" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Save changes'}</button>
      </>}
    >
      <div className="grid2">
        <div>
          <div className="panel">
            <div className="panel-title">Basics</div>
            <div className="field"><span className="label">Name</span><input className={'input' + (fields.name ? ' invalid' : '')} value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
            <div className="field"><span className="label">Category</span>
              <select className="select" value={form.category} onChange={(e) => set('category', e.target.value)}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div className="field"><span className="label">Description</span>
              <textarea className="textarea" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="What is it like to work here?" />
            </div>
            <div className="field"><span className="label">Seat tip</span>
              <input className="input" value={form.seat_tip ?? ''} onChange={(e) => set('seat_tip', e.target.value)} placeholder="e.g. go up one level, sockets along the wall" />
            </div>
            <div className="row g8">
              <div className="field grow"><span className="label">Address</span><input className="input" value={form.address_line1} onChange={(e) => set('address_line1', e.target.value)} /></div>
              <div className="field" style={{ width: 120 }}><span className="label">Postcode</span><input className="input" value={form.postcode} onChange={(e) => set('postcode', e.target.value)} /></div>
            </div>
            <div className="field"><span className="label">Website</span><input className="input" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} /></div>
          </div>

          <div className="panel">
            <div className="panel-title">House rules</div>
            <div className="seg-row"><span className="name">Customers must buy something</span><Toggle checked={!!form.buy_in_required} onChange={(v) => set('buy_in_required', v)} label="" /></div>
            {!!form.buy_in_required && (
              <div className="field mt12"><span className="label">Minimum spend (£)</span><input className="input" inputMode="decimal" value={form.min_spend_gbp ?? ''} onChange={(e) => set('min_spend_gbp', e.target.value)} /></div>
            )}
            <div className="row g8 mt12">
              <div className="field grow"><span className="label">Desk seats</span><input className="input" inputMode="numeric" value={form.desk_seats ?? ''} onChange={(e) => set('desk_seats', e.target.value)} /></div>
              <div className="field grow"><span className="label">Time limit (min)</span><input className="input" inputMode="numeric" value={form.time_limit_minutes ?? ''} onChange={(e) => set('time_limit_minutes', e.target.value)} placeholder="none" /></div>
            </div>
            <div className="field"><span className="label">Price note</span><input className="input" value={form.price_note ?? ''} onChange={(e) => set('price_note', e.target.value)} placeholder="Free. Buy a drink to use a table." /></div>
          </div>

          <div className="panel">
            <div className="panel-title">Desk facts — what you claim</div>
            {[
              { k: 'wifi', label: 'WiFi' }, { k: 'power', label: 'Power' },
              { k: 'quiet', label: 'Quiet' }, { k: 'welcome', label: 'Welcome' },
            ].map((a) => (
              <div className="seg-row" key={a.k}>
                <span className="name">{a.label}</span>
                <span className="seg">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} className={'seg-btn' + (Number(form[a.k]) === n ? ' on' : '')} onClick={() => set(a.k, n)}>{n}</button>
                  ))}
                </span>
              </div>
            ))}
            <p className="tiny muted mt8">Visitors rate the same four axes. Large disagreements are visible on your listing — that is intentional.</p>
          </div>

          <div className="panel">
            <div className="panel-title">Accessibility <span className="tiny muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(declared, not audited)</span></div>
            <div className="seg-row"><span className="name">Step-free access</span><Toggle checked={!!form.step_free} onChange={(v) => set('step_free', v)} label="" /></div>
            <div className="seg-row"><span className="name">Accessible toilet</span><Toggle checked={!!form.accessible_toilet} onChange={(v) => set('accessible_toilet', v)} label="" /></div>
            <div className="seg-row"><span className="name">Toilets available</span><Toggle checked={!!form.has_toilets} onChange={(v) => set('has_toilets', v)} label="" /></div>
          </div>
        </div>

        <div>
          <div className="panel">
            <div className="panel-title">Opening hours</div>
            {WEEK.map(([key, label]) => dayRow(key, label))}
            <p className="tiny muted mt8">Today: {todayKey() === 'mon' ? 'Monday' : ''} — times are shown in Europe/London.</p>
          </div>

          <div className="panel">
            <div className="panel-title">Listing quality</div>
            <div className="row g8">
              <div style={{ flex: 1, height: 8, background: 'var(--line)', borderRadius: 4 }}>
                <div style={{ width: `${Math.round((venue as any).completeness * 100)}%`, height: 8, background: 'var(--brand)', borderRadius: 4 }} />
              </div>
              <span className="small strong">{Math.round((venue as any).completeness * 100)}%</span>
            </div>
            <p className="tiny muted mt8">Complete listings rank better on the completeness signal — and answer the questions people actually have.</p>
          </div>

          <button className="btn primary block mt12" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Save changes'}</button>
        </div>
      </div>
    </ConsoleShell>
  );
}

// ------------------------------------------------------------------- offers --

const localDT = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function OpsOffers() {
  const { data } = useOps();
  const toast = useToast();
  const [items, setItems] = useState<Offer[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    venue_id: '', kind: 'offer', title: '', body: '', cta_url: '',
    starts_at: localDT(new Date()), ends_at: localDT(new Date(Date.now() + 14 * 86400_000)),
  });

  const load = () => api<{ items: Offer[] }>('/operator/offers').then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (data && !f.venue_id && data.venues[0]) setF((p) => ({ ...p, venue_id: data.venues[0].id })); }, [data, f.venue_id]);

  const create = async () => {
    setBusy(true);
    try {
      await api('/operator/offers', { method: 'POST', body: f });
      toast.push(f.kind === 'sponsored' ? 'Sponsored request sent for approval.' : 'Offer published.', { tone: 'ok' });
      setOpen(false);
      await load();
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not publish.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConsoleShell
      nav={NAV}
      title="Offers & advertising"
      subtitle="Offers are free and organic. Paid placement is capped, labelled, and reviewed by a human."
      actions={<button className="btn primary sm" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> New offer</button>}
    >
      {items === null ? <Spinner dark /> : items.length === 0 ? (
        <div className="panel"><Empty icon="🎟" title="No offers yet">A time-boxed perk is the cheapest way to win an afternoon of trade — “filter coffee £1 after 2pm”.</Empty></div>
      ) : (
        <div className="panel" style={{ padding: 0 }}>
          <table className="table">
            <thead><tr><th>Offer</th><th>Type</th><th>Status</th><th className="mono">Views</th><th className="mono">Clicks</th><th className="mono">CTR</th></tr></thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <div className="strong">{o.title}</div>
                    <div className="tiny muted">{o.venue_name} · ends {dayLabel(o.ends_at)}</div>
                  </td>
                  <td><span className="badge" style={{ color: o.kind === 'sponsored' ? '#7c3aed' : '#475569' }}>{o.kind}</span></td>
                  <td><StatusBadge status={o.status} /></td>
                  <td className="mono">{o.impressions}</td>
                  <td className="mono">{o.clicks}</td>
                  <td className="mono">{o.impressions ? `${Math.round((o.clicks / o.impressions) * 100)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">How promotion works here</div>
        <ul className="small muted" style={{ paddingLeft: 18, margin: 0, lineHeight: 1.7 }}>
          <li>Offers are free, organic, and shown on your listing.</li>
          <li>Sponsored slots are paid, capped at <b>one per ten results</b>, and always labelled.</li>
          <li>Your Perch Score and live status are never altered by money.</li>
          <li>A sponsored venue with no free seats or closed doors is never promoted.</li>
        </ul>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="New offer" subtitle="Offers go live immediately. Sponsored placement needs approval.">
        <div className="field"><span className="label">Venue</span>
          <select className="select" value={f.venue_id} onChange={(e) => setF({ ...f, venue_id: e.target.value })}>
            {(data?.venues ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="row g8 mb12">
          <button className={'chip' + (f.kind === 'offer' ? ' on' : '')} onClick={() => setF({ ...f, kind: 'offer' })}>Free offer</button>
          <button className={'chip' + (f.kind === 'sponsored' ? ' on' : '')} onClick={() => setF({ ...f, kind: 'sponsored' })}>Sponsored slot</button>
        </div>
        <div className="field"><span className="label">Title</span><input className="input" maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Filter coffee £1 after 2pm" /></div>
        <div className="field"><span className="label">Body</span><textarea className="textarea" maxLength={200} style={{ minHeight: 70 }} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
        <div className="row g8">
          <div className="field grow"><span className="label">Starts</span><input className="input" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></div>
          <div className="field grow"><span className="label">Ends</span><input className="input" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></div>
        </div>
        {f.kind === 'sponsored' && (
          <div className="banner info">This requests a paid placement. It cannot go live until an admin approves it, and it will be labelled “Sponsored”.</div>
        )}
        <button className="btn primary block" onClick={create} disabled={busy || f.title.length < 3 || !f.venue_id}>{busy ? <Spinner /> : f.kind === 'sponsored' ? 'Request placement' : 'Publish offer'}</button>
      </Sheet>
    </ConsoleShell>
  );
}

// ------------------------------------------------------------------ reviews --

export function OpsReviews() {
  const toast = useToast();
  const [items, setItems] = useState<any[] | null>(null);
  const [replying, setReplying] = useState<string | null>(null);
  const [text, setText] = useState('');

  const load = () => api<{ items: any[] }>('/operator/reviews').then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);

  const reply = async (id: string) => {
    try {
      await api(`/operator/reviews/${id}/reply`, { method: 'POST', body: { body: text } });
      toast.push('Reply published.', { tone: 'ok' });
      setReplying(null);
      setText('');
      await load();
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not reply.');
    }
  };

  return (
    <ConsoleShell nav={NAV} title="Reviews" subtitle="You can reply once to any review. You can never edit or delete one — that's the trust contract.">
      {items === null ? <Spinner dark /> : items.length === 0 ? (
        <div className="panel"><Empty icon="💬" title="No reviews yet">Reviews arrive as people use the listing. A reply to a critical review does more than a five-star one.</Empty></div>
      ) : (
        <div className="panel">
          {items.map((r) => (
            <div className="review" key={r.id}>
              <div className="between wrap g8">
                <div className="row g8">
                  <div className="avatar">{String(r.display_name ?? '?').slice(0, 1)}</div>
                  <div>
                    <div className="strong small">{r.display_name} <span className="muted" style={{ fontWeight: 400 }}>on</span> {r.venue_name}</div>
                    <div className="tiny muted">{dayLabel(r.created_at)} · {r.status}</div>
                  </div>
                </div>
                <span className="stars">{stars(r.rating)}</span>
              </div>
              <p className="small mt8" style={{ color: 'var(--body)' }}>{r.body}</p>

              {r.operator_reply ? (
                <div className="reply"><div className="tiny strong">Your reply</div><p className="small mt8">{r.operator_reply}</p></div>
              ) : replying === r.id ? (
                <div className="mt12">
                  <textarea className="textarea" style={{ minHeight: 80 }} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the content, not the rating." />
                  <div className="row g8 mt8">
                    <button className="btn sm" onClick={() => setReplying(null)}>Cancel</button>
                    <button className="btn primary sm" onClick={() => reply(r.id)} disabled={text.trim().length < 5}>Post reply</button>
                  </div>
                </div>
              ) : (
                <button className="btn sm mt12" onClick={() => { setReplying(r.id); setText(''); }}>Reply</button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="disclaimer">Replying is public and attributed to the venue. Never offer incentives in exchange for changing a review.</p>
    </ConsoleShell>
  );
}
