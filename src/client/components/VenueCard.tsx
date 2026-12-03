import { Link } from 'react-router-dom';
import type { Venue } from '../../shared/types.ts';
import { CATEGORIES } from '../../shared/types.ts';
import { Bars, LivePill } from './ui';
import { distanceLabel, hoursLabel, liveSub, priceLabel } from '../lib/format';

const iconFor = (category: string) => CATEGORIES.find((c) => c.id === category)?.icon ?? '📍';

export function VenueCard({ v, compact }: { v: Venue; compact?: boolean }) {
  const closed = v.hours_known && !v.open_now;
  return (
    <Link to={`/venue/${v.slug}`} className="card card-link venue-card" aria-label={`${v.name}, ${closed ? 'closed now' : v.live.state === 'seats_free' ? 'seats free' : v.live.state.replace('_', ' ')}, ${distanceLabel(v.distance_m)} away`}>
      <div className={`thumb ${v.category}`} aria-hidden="true">{iconFor(v.category)}</div>
      <div style={{ minWidth: 0 }}>
        <div className="between" style={{ alignItems: 'flex-start', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div className="card-title">
              {v.name}
            </div>
            <div className="card-sub">
              {CATEGORIES.find((c) => c.id === v.category)?.label ?? 'Place'} · {distanceLabel(v.distance_m)}
              {v.hours_known ? ` · ${hoursLabel(v)}` : ''}
              {v.step_free === 1 ? ' · ♿' : ''}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0, alignItems: 'center' }}>
            {v.verified === 1 && <span className="badge verified">Verified</span>}
            {v.sponsored && <span className="badge sponsored">Sponsored</span>}
          </div>
        </div>

        <div className="live-row">
          {closed ? (
            <span className="pill closed"><span className="dot" />Closed</span>
          ) : (
            <LivePill state={v.live.state} />
          )}
          <span>{closed ? 'Live reports pause while closed' : liveSub(v)}</span>
        </div>

        {!compact && (
          <div className="row g12 wrap" style={{ marginTop: 8 }}>
            {v.perch_score != null ? (
              <span className="score">
                <span className="n">Perch {v.perch_score}</span>
                <span className="d">/100</span>
              </span>
            ) : (
              <span className="badge new">New</span>
            )}
            {v.avg_rating != null && (
              <span className="small muted">
                <span className="stars">{'★'.repeat(Math.round(v.avg_rating))}</span> {v.avg_rating.toFixed(1)}
                {v.review_count > 0 ? ` (${v.review_count})` : ''}
              </span>
            )}
            <span className="attr" title="WiFi">wifi <b>{v.wifi}</b></span>
            <span className="attr" title="Power">power <b>{v.power}</b></span>
            <span className="attr" title="Quiet">quiet <b>{v.quiet}</b></span>
          </div>
        )}

        {!compact && (
          <div className="tiny muted" style={{ marginTop: 7 }}>{priceLabel(v)}</div>
        )}
      </div>
    </Link>
  );
}

export function VenueRow({ v }: { v: Venue }) {
  return (
    <Link to={`/venue/${v.slug}`} className="kv" style={{ color: 'inherit', textDecoration: 'none' }}>
      <span className="row g8" style={{ minWidth: 0 }}>
        <span className={`thumb ${v.category}`} style={{ width: 30, height: 30, fontSize: 15, borderRadius: 7 }}>
          {iconFor(v.category)}
        </span>
        <span style={{ minWidth: 0 }}>
          <span className="strong" style={{ display: 'block', fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
          <span className="tiny muted">{distanceLabel(v.distance_m)} · {liveSub(v)}</span>
        </span>
      </span>
      <LivePill state={v.live.state} small />
    </Link>
  );
}

export function FactsTable({
  v, crowd,
}: { v: Venue; crowd: Record<string, number | null> }) {
  const rows: { key: keyof Venue; label: string; crowdKey: string }[] = [
    { key: 'wifi', label: 'WiFi', crowdKey: 'wifi_avg' },
    { key: 'power', label: 'Power', crowdKey: 'power_avg' },
    { key: 'quiet', label: 'Quiet', crowdKey: 'quiet_avg' },
    { key: 'welcome', label: 'Welcome', crowdKey: 'welcome_avg' },
  ];
  return (
    <div className="facts">
      <div className="fact-head">
        <span />
        <span>visitor ratings</span>
        <span>crowd</span>
        <span>venue</span>
      </div>
      {rows.map((r) => {
        const claimed = Number(v[r.key]);
        const actual = crowd[r.crowdKey];
        return (
          <div className="fact" key={r.key}>
            <span className="muted">{r.label}</span>
            <span className="row g8">
              <Bars value={actual ?? claimed} />
            </span>
            <span className="val">{actual != null ? (actual as number).toFixed(1) : '—'}</span>
            <span className="claimed">{claimed}</span>
          </div>
        );
      })}
    </div>
  );
}
