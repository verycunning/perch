import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Offer, Review, Venue } from '../../shared/types.ts';
import { AXES, CATEGORIES } from '../../shared/types.ts';
import { api, ApiError, submit, track } from '../lib/api';
import { useAuth, useLocation } from '../lib/session';
import { useToast, Icon, LivePill, Sheet, Spinner, Bars, Empty } from '../components/ui';
import { FactsTable } from '../components/VenueCard';
import { dayLabel, distanceLabel, hoursLabel, liveSub, priceLabel, stars, timeAgo, walkEstimate, WEEK, todayKey } from '../lib/format';

interface Detail {
  venue: Venue;
  offers: Offer[];
  reviews_preview: Review[];
  breakdown: Record<string, number>;
  is_owner: boolean;
}

export default function VenuePage() {
  const { slug } = useParams();
  const { place } = useLocation();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<Detail | null>(null);
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  const load = () => {
    if (!slug) return;
    setLoading(true);
    api<Detail>(`/venues/${slug}?lat=${place.lat}&lng=${place.lng}`)
      .then((d) => { setData(d); setSaved(!!d.venue.saved); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [slug, place.lat, place.lng]);

  useEffect(() => {
    if (!showAllReviews || !slug) return;
    api<{ items: Review[] }>(`/venues/${slug}/reviews?limit=20`)
      .then((r) => setReviews(r.items))
      .catch(() => setReviews([]));
  }, [showAllReviews, slug]);

  if (loading && !data) {
    return <div className="container mt24"><div className="skeleton" style={{ height: 180, borderRadius: 12 }} /></div>;
  }
  if (error || !data) {
    return (
      <div className="container">
        <Empty icon="🧭" title="We couldn’t find that venue">
          {error ?? 'It may have been removed.'} <Link to="/">Back to search</Link>
        </Empty>
      </div>
    );
  }

  const v = data.venue;
  const closed = v.hours_known && !v.open_now;
  const hours: Record<string, [string, string][]> = (() => {
    try { return JSON.parse(v.opening_hours || '{}'); } catch { return {}; }
  })();
  const crowd: Record<string, number | null> = {
    wifi_avg: v.wifi_avg ?? null,
    power_avg: v.power_avg ?? null,
    quiet_avg: v.quiet_avg ?? null,
    welcome_avg: v.welcome_avg ?? null,
  };

  const onSaved = async () => {
    if (!user) {
      toast.push('Sign in to save venues.');
      return;
    }
    const next = !saved;
    setSaved(next);
    try {
      await api(`/venues/${v.id}/saved`, { method: next ? 'PUT' : 'DELETE' });
      toast.push(next ? 'Saved.' : 'Removed from saved.', { tone: 'ok' });
    } catch {
      setSaved(!next);
      toast.push('That didn’t save. Try again.');
    }
  };

  const directions = () => {
    const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
    const url = isApple
      ? `https://maps.apple.com/?daddr=${v.lat},${v.lng}&dirflg=w`
      : `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}&travelmode=walking`;
    track('directions_click', { venue_id: v.id });
    window.open(url, '_blank', 'noopener');
  };

  const report = async () => {
    if (!user) return toast.push('Sign in to report a problem.');
    try {
      await api('/reports', { method: 'POST', body: { subject_type: 'venue', subject_id: v.id, reason: 'inaccurate' } });
      toast.push('Thanks for flagging — a human will look at it.', { tone: 'ok' });
    } catch (e) {
      toast.push(e instanceof ApiError ? e.message : 'Could not send that report.');
    }
  };

  const shownReviews = reviews ?? data.reviews_preview;

  return (
    <div className="container" style={{ paddingBottom: 150 }}>
      <div className="row g8 mt16" style={{ marginBottom: 12 }}>
        <Link to="/" className="btn sm"><Icon name="chevron" size={14} /> Back</Link>
        {v.verified === 1 && <span className="badge verified">Verified venue</span>}
        {data.is_owner && <span className="badge">You manage this</span>}
      </div>

      <div className="row g12" style={{ alignItems: 'flex-start' }}>
        <div className={`thumb ${v.category}`} style={{ width: 56, height: 56, fontSize: 24 }} aria-hidden="true">
          {CATEGORIES.find((c) => c.id === v.category)?.icon ?? '📍'}
        </div>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 22 }}>{v.name}</h1>
          <div className="small muted mt8">
            {CATEGORIES.find((c) => c.id === v.category)?.label} · {distanceLabel(v.distance_m)} · {walkEstimate(v.distance_m)}
          </div>
          <div className="tiny muted mt8">{v.address_line1}, {v.city} {v.postcode}</div>
        </div>
      </div>

      {/* live status is the hero of this screen */}
      <div className="panel mt16" style={{ borderColor: closed ? undefined : v.live.state === 'seats_free' ? '#bbf7d0' : undefined, background: !closed && v.live.state === 'seats_free' ? '#f0fdf4' : undefined }}>
        <div className="between wrap g8">
          <div>
            {closed ? (
              <span className="pill closed"><span className="dot" />Closed</span>
            ) : (
              <LivePill state={v.live.state} />
            )}
            <div className="small muted mt8">
              {closed
                ? `Closed now. Live seat reports don’t apply until it opens.${v.closes_at ? ` Closes at ${v.closes_at}.` : ''}`
                : v.live.state === 'unknown'
                  ? 'No recent reports. Be the first — it takes one tap.'
                  : liveSub(v)}
            </div>
          </div>
          <button
            className={'btn ' + (closed ? 'ghost' : 'primary')}
            onClick={() => user ? setCheckinOpen(true) : toast.push('Sign in to report seats.')}
          >
            <Icon name="check" size={16} /> {closed ? 'It’s actually open' : 'I’m here'}
          </button>
        </div>
        {v.live.confidence === 'high' && v.live.report_count > 1 && (
          <div className="tiny muted mt8">Confidence: high — {v.live.report_count} reports in the last 90 minutes.</div>
        )}
      </div>

      <div className="row g16 wrap mt16">
        <div>
          <div className="muted tiny">PERCH SCORE</div>
          <div className="score" style={{ marginTop: 2 }}>
            {v.perch_score == null ? <span className="badge new">New — needs 3 reviews</span> : (
              <>
                <span className="n" style={{ fontSize: 22 }}>{v.perch_score}</span>
                <span className="d">/100</span>
              </>
            )}
          </div>
        </div>
        <div className="grow" />
        <div style={{ textAlign: 'right' }}>
          <div className="muted tiny">VISITORS SAY</div>
          <div className="mt8">
            <span className="stars">{stars(v.avg_rating)}</span>{' '}
            <span className="strong">{v.avg_rating ? v.avg_rating.toFixed(1) : '—'}</span>{' '}
            <span className="small muted">({v.review_count})</span>
          </div>
        </div>
      </div>

      {v.description && <p className="mt16" style={{ color: 'var(--body)' }}>{v.description}</p>}
      {v.seat_tip && (
        <div className="banner info mt12"><span aria-hidden="true">💡</span><span>{v.seat_tip}</span></div>
      )}

      <div className="panel mt16">
        <div className="panel-title">House rules</div>
        <div className="row wrap g8">
          <span className="attr">{v.buy_in_required ? '☕' : '✓'} {priceLabel(v)}</span>
          {v.time_limit_minutes && <span className="attr">⏱ {v.time_limit_minutes >= 60 ? `${v.time_limit_minutes / 60} h limit` : `${v.time_limit_minutes} min limit`}</span>}
          {v.desk_seats != null && <span className="attr">💻 {v.desk_seats} desk seats</span>}
          {v.welcome >= 4 && <span className="attr">👍 Laptops welcome</span>}
          {v.welcome <= 2 && <span className="attr" style={{ background: '#fef3c7', color: '#92400e' }}>⚠ Table service at peak</span>}
          {v.has_toilets === 1 && <span className="attr">🚻 Toilets</span>}
        </div>
        {v.price_note && <p className="small muted mt12">{v.price_note}</p>}
      </div>

      <div className="panel mt12">
        <div className="between">
          <div className="panel-title" style={{ marginBottom: 0 }}>The desk facts</div>
          <span className="tiny muted">crowd vs venue</span>
        </div>
        <div className="mt12"><FactsTable v={v} crowd={crowd} /></div>
        <div className="row wrap g8 mt12">
          <span className="attr">{v.step_free ? '♿ Step-free' : '⚠ Not step-free'}</span>
          <span className="attr">{v.accessible_toilet ? '🚻 Accessible toilet' : 'No accessible toilet listed'}</span>
          <button className="btn link tiny" onClick={report} style={{ fontSize: 11.5 }}>Report inaccurate</button>
        </div>
        <p className="tiny muted mt12">
          Desk facts are reported by the venue and by visitors, not surveyed by Perch. Ratings on the left are crowd averages.
        </p>
      </div>

      {data.offers.length > 0 && (
        <div className="mt12">
          {data.offers.map((o) => (
            <div className="offer-card mb8" key={o.id}>
              <span className="ico" aria-hidden="true">🎟</span>
              <div className="grow">
                <div className="strong small">{o.title}</div>
                {o.body && <div className="tiny muted">{o.body}</div>}
              </div>
              <span className="badge" style={{ color: '#6d28d9' }}>{o.kind}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt16">
        <div className="between mb8">
          <h2>Reviews {v.review_count > 0 && <span className="muted small">({v.review_count})</span>}</h2>
          <button className="btn sm" onClick={() => user ? setReviewOpen(true) : toast.push('Sign in to review a venue.')}>
            Write a review
          </button>
        </div>

        {v.review_count > 0 && (
          <div className="row g8 wrap mb12">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = data.breakdown[String(n)] ?? 0;
              const pct = v.review_count ? (c / v.review_count) * 100 : 0;
              return (
                <div key={n} className="row g8 tiny muted" style={{ width: '100%' }}>
                  <span style={{ width: 12 }}>{n}</span>
                  <span style={{ flex: 1, height: 5, background: 'var(--line)', borderRadius: 3 }}>
                    <span style={{ display: 'block', width: `${pct}%`, height: 5, background: '#f59e0b', borderRadius: 3 }} />
                  </span>
                  <span className="mono" style={{ width: 18, textAlign: 'right' }}>{c}</span>
                </div>
              );
            })}
          </div>
        )}

        {shownReviews.length === 0 ? (
          <div className="panel"><p className="small muted">No reviews yet. If you’ve worked here, you’d be the first — that’s genuinely useful to the next person.</p></div>
        ) : (
          <div className="panel">
            {shownReviews.map((r) => (
              <div className="review" key={r.id}>
                <div className="row g8">
                  <div className="avatar" aria-hidden="true">{(r.display_name ?? '?').slice(0, 1).toUpperCase()}</div>
                  <div>
                    <div className="strong small">{r.display_name}</div>
                    <div className="tiny muted">{dayLabel(r.created_at)}{r.visited_on ? ` · visited ${dayLabel(r.visited_on)}` : ''}{r.spend_gbp ? ` · spent £${r.spend_gbp.toFixed(2)}` : ''}</div>
                  </div>
                  <div className="right stars" aria-label={`${r.rating} out of 5`}>{stars(r.rating)}</div>
                </div>
                {r.title && <div className="strong mt8" style={{ fontSize: 14 }}>{r.title}</div>}
                <p className="small mt8" style={{ color: 'var(--body)' }}>{r.body}</p>
                <div className="row g12 wrap mt8">
                  {AXES.map((a) => {
                    const val = (r as any)[a.id];
                    return val ? (
                      <span className="tiny muted" key={a.id}>{a.label} <Bars value={val} /></span>
                    ) : null;
                  })}
                </div>
                {r.operator_reply && (
                  <div className="reply">
                    <div className="tiny strong">Response from the venue</div>
                    <p className="small mt8">{r.operator_reply}</p>
                  </div>
                )}
              </div>
            ))}
            {!reviews && v.review_count > shownReviews.length && (
              <button className="btn ghost block mt8" onClick={() => setShowAllReviews(true)}>
                Show all {v.review_count} reviews
              </button>
            )}
          </div>
        )}
      </div>

      <div className="panel mt12">
        <div className="panel-title">Opening hours</div>
        <div className="kv"><span className="k">Today</span><span className="v">{hoursLabel(v)}</span></div>
        {WEEK.map(([key, label]) => {
          const ranges = hours[key] ?? [];
          return (
            <div className="kv" key={key} style={key === todayKey() ? { fontWeight: 650 } : undefined}>
              <span className="k">{label}</span>
              <span className="v">{ranges.length ? ranges.map((r) => `${r[0]}–${r[1]}`).join(', ') : 'Closed'}</span>
            </div>
          );
        })}
      </div>

      <p className="disclaimer">
        Desk facts are reported by venues and visitors, not surveyed by Perch. Live seat reports are crowd-sourced and
        decay after 90 minutes — check before you travel.
        {' '}<button className="btn link" style={{ fontSize: 11.5 }} onClick={report}>Something wrong?</button>
      </p>

      <div className="stickycta" style={{ bottom: 'calc(var(--tab-h) + env(safe-area-inset-bottom))' }}>
        <div className="stickycta-inner">
          <button className="btn primary grow" onClick={directions}>
            <Icon name="arrow" size={16} /> Directions
          </button>
          <button className="btn" onClick={onSaved} aria-pressed={saved}>
            <Icon name="bookmark" size={16} /> {saved ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      <CheckinSheet
        open={checkinOpen}
        venue={v}
        onClose={() => setCheckinOpen(false)}
        onDone={(live) => {
          setData((d) => d ? { ...d, venue: { ...d.venue, live } } : d);
        }}
      />
      <ReviewSheet
        open={reviewOpen}
        venue={v}
        onClose={() => setReviewOpen(false)}
        onDone={() => { setReviewOpen(false); setReviews(null); load(); toast.push('Review posted. Thank you.', { tone: 'ok' }); }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- check-in --

function CheckinSheet({
  open, venue, onClose, onDone,
}: { open: boolean; venue: Venue; onClose: () => void; onDone: (live: any) => void }) {
  const toast = useToast();
  const [state, setState] = useState<'seats_free' | 'filling_up' | 'no_seats'>('seats_free');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await submit<any>(`/venues/${venue.id}/checkins`, 'POST', { state, note: note || undefined }, 'seat report');
      if (res && res.queued) {
        toast.push('Saved — we’ll send it when you’re back online.');
        onDone({ state, age_min: 0, report_count: venue.live.report_count + 1, count_30: 1, confidence: 'medium', source: 'user' });
      } else {
        toast.push('Thanks — reported.', {
          tone: 'ok',
        });
        onDone(res.live);
      }
      onClose();
      setNote('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send that report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="How’s it looking right now?" subtitle={venue.name}>
      <div className="states" role="radiogroup" aria-label="Seat availability">
        {[
          { k: 'seats_free', ico: '●●●', lbl: 'Seats free' },
          { k: 'filling_up', ico: '●●○', lbl: 'Filling up' },
          { k: 'no_seats', ico: '○○○', lbl: 'Full' },
        ].map((s) => (
          <button
            key={s.k}
            className={`state-btn ${s.k === 'seats_free' ? 'free' : s.k === 'filling_up' ? 'filling' : 'full'} ${state === s.k ? 'on' : ''}`}
            onClick={() => setState(s.k as any)}
            role="radio"
            aria-checked={state === s.k}
          >
            <span className="ico" aria-hidden="true">{s.ico}</span>
            <span className="lbl">{s.lbl}</span>
          </button>
        ))}
      </div>

      <input
        className="input"
        placeholder="Optional: “back corner by the windows”"
        value={note}
        maxLength={140}
        onChange={(e) => setNote(e.target.value)}
        aria-label="Optional note"
      />

      {error && <div className="banner error mt12">{error}</div>}

      <button className="btn primary block mt16" onClick={send} disabled={busy}>
        {busy ? <Spinner /> : 'Report seats'}
      </button>
      <p className="tiny muted mt8" style={{ textAlign: 'center' }}>
        One report per 30 minutes. Reports decay after 90 minutes.
      </p>
    </Sheet>
  );
}

// ------------------------------------------------------------------ review --

function ReviewSheet({ open, venue, onClose, onDone }: { open: boolean; venue: Venue; onClose: () => void; onDone: () => void }) {
  const [rating, setRating] = useState(4);
  const [axes, setAxes] = useState<Record<string, number>>({ wifi: 4, power: 4, quiet: 4, welcome: 4 });
  const [body, setBody] = useState('');
  const [spend, setSpend] = useState('');
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setFields({});
    setError(null);
    try {
      await submit(`/venues/${venue.id}/reviews`, 'PUT', {
        rating, wifi: axes.wifi, power: axes.power, quiet: axes.quiet, welcome: axes.welcome,
        body, spend_gbp: spend ? Number(spend) : null,
      }, 'review');
      onDone();
    } catch (e) {
      if (e instanceof ApiError) {
        setFields(e.fields ?? {});
        setError(e.message);
      } else {
        setError('Could not save that review.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Review this venue" subtitle={venue.name}>
      <div className="seg-row">
        <span className="name">Overall</span>
        <span className="seg">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={'seg-btn' + (rating === n ? ' on' : '')} onClick={() => setRating(n)} aria-label={`${n} stars`}>
              {n}
            </button>
          ))}
        </span>
      </div>

      {AXES.map((a) => (
        <div className="seg-row" key={a.id}>
          <span className="name">{a.label}</span>
          <span className="seg">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                className={'seg-btn' + (axes[a.id] === n ? ' on' : '')}
                onClick={() => setAxes((prev) => ({ ...prev, [a.id]: n }))}
                aria-label={`${a.label} ${n}`}
              >
                {n}
              </button>
            ))}
          </span>
        </div>
      ))}
      <p className="tiny muted mt8">
        WiFi {axes.wifi} means {AXES[0].high}; 1 means {AXES[0].low}. One scale, so venues and visitors are comparable.
      </p>

      <div className="field mt16">
        <span className="label">What should the next person know?</span>
        <textarea
          className={'textarea' + (fields.body ? ' invalid' : '')}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Was it quiet? Were there sockets? Did you feel welcome staying for two hours?"
          maxLength={2000}
        />
        <div className="between mt8">
          <span className="tiny muted">{body.trim().length}/2000 · minimum 20</span>
          {fields.body && <span className="error-text">{fields.body}</span>}
        </div>
      </div>

      <div className="field">
        <span className="label">Spent (optional)</span>
        <input className="input" inputMode="decimal" placeholder="£" value={spend} onChange={(e) => setSpend(e.target.value)} />
      </div>

      {error && !fields.body && <div className="banner error">{error}</div>}

      <button className="btn primary block mt12" onClick={send} disabled={busy || body.trim().length < 20}>
        {busy ? <Spinner /> : 'Post review'}
      </button>
    </Sheet>
  );
}
