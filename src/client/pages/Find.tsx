import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Venue } from '../../shared/types.ts';
import { CATEGORIES } from '../../shared/types.ts';
import { api } from '../lib/api';
import { useLocation } from '../lib/session';
import { VenueCard } from '../components/VenueCard';
import { Bars, Empty, Icon, Sheet, SkeletonCards, Toggle } from '../components/ui';

interface SearchResponse {
  items: Venue[];
  total: number;
  page: number;
  sponsored_slot: number | null;
  center: { lat: number; lng: number };
  radius: number;
}

const RADII = [
  { v: '800', label: '800 m' },
  { v: '1500', label: '1.5 km' },
  { v: '3000', label: '3 km' },
  { v: '10000', label: '10 km' },
];

const FILTER_KEYS = ['q', 'category', 'wifi', 'power', 'quiet', 'welcome', 'free', 'step_free', 'open_now', 'live', 'radius', 'sort'] as const;

export default function Find() {
  const [sp, setSp] = useSearchParams();
  const { place, locate, locating } = useLocation();
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [input, setInput] = useState(sp.get('q') ?? '');

  const setParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(sp);
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
      next.delete('page');
      setSp(next, { replace: true });
    },
    [sp, setSp],
  );

  const query = (() => {
    const qs = new URLSearchParams({
      lat: String(place.lat),
      lng: String(place.lng),
      radius: sp.get('radius') ?? '1500',
      limit: '12',
      sort: sp.get('sort') ?? 'best',
      page: sp.get('page') ?? '1',
    });
    for (const key of FILTER_KEYS) {
      const v = sp.get(key);
      if (v && key !== 'radius' && key !== 'sort') qs.set(key, v);
    }
    return qs.toString();
  })();

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api<SearchResponse>(`/venues?${query}`, { signal: ctrl.signal })
      .then((r) => setData(r))
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message ?? 'Could not load venues.');
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [query]);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => {
      if (input !== (sp.get('q') ?? '')) setParam('q', input || null);
    }, 260);
    return () => clearTimeout(t);
  }, [input, sp, setParam]);

  const activeCount = FILTER_KEYS.filter((k) => !['q', 'sort', 'radius'].includes(k) && sp.get(k)).length;
  const radius = Number(sp.get('radius') ?? 1500);

  return (
    <div className="container">
      <div className="search-wrap">
        <Icon name="search" size={17} />
        <input
          className="search"
          placeholder="Quiet place with power…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Search venues"
          enterKeyHint="search"
        />
        {input && (
          <button className="search-clear" onClick={() => setInput('')} aria-label="Clear search">
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      <div className="chips">
        <button className="chip" onClick={() => setFiltersOpen(true)}>
          <Icon name="refresh" size={14} /> Filters
          {activeCount > 0 && <span className="count">{activeCount}</span>}
        </button>
        <button className={'chip' + (sp.get('open_now') ? ' on' : '')} onClick={() => setParam('open_now', sp.get('open_now') ? null : '1')}>
          Open now
        </button>
        <button className={'chip' + (sp.get('live') ? ' on' : '')} onClick={() => setParam('live', sp.get('live') ? null : '1')}>
          Seats free
        </button>
        <button className={'chip' + (sp.get('free') ? ' on' : '')} onClick={() => setParam('free', sp.get('free') ? null : '1')}>
          Free to sit
        </button>
        <button className={'chip' + (sp.get('quiet') ? ' on' : '')} onClick={() => setParam('quiet', sp.get('quiet') ? null : '4')}>
          Quiet 4+
        </button>
        <button className={'chip' + (sp.get('step_free') ? ' on' : '')} onClick={() => setParam('step_free', sp.get('step_free') ? null : '1')}>
          ♿ Step-free
        </button>
      </div>

      <div className="between" style={{ marginTop: 14, marginBottom: 10 }}>
        <div className="small muted">
          {loading && !data ? 'Searching…' : `${data?.total ?? 0} place${data?.total === 1 ? '' : 's'} within ${radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}`}
        </div>
        <select
          className="select"
          style={{ width: 'auto', padding: '6px 8px', fontSize: 12.5, borderRadius: 8 }}
          value={sp.get('sort') ?? 'best'}
          onChange={(e) => setParam('sort', e.target.value)}
          aria-label="Sort results"
        >
          <option value="best">Best match</option>
          <option value="nearest">Nearest</option>
          <option value="live">Seats free first</option>
          <option value="rating">Top rated</option>
        </select>
      </div>

      {place.label === 'Bloomsbury, London' && (
        <div className="banner info">
          <Icon name="pin" size={16} />
          <span className="grow">Showing central London. Use your location for better results.</span>
          <button className="btn sm" onClick={() => void locate().catch(() => {})} disabled={locating}>
            {locating ? 'Locating…' : 'Locate me'}
          </button>
        </div>
      )}

      {error && <div className="banner error">{error}</div>}

      {loading && !data ? (
        <SkeletonCards n={4} />
      ) : data && data.items.length === 0 ? (
        <Empty icon="🔍" title="Nothing matches yet">
          {activeCount > 0
            ? 'Try widening the radius or dropping a filter.'
            : 'No venues here yet. If you know a good spot, tell us about it.'}
        </Empty>
      ) : (
        <div>
          {data?.items.map((v) => <VenueCard key={v.id} v={v} />)}
        </div>
      )}

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" subtitle="Applied instantly — results update behind this sheet.">
        <div className="panel-title">Category</div>
        <div className="row wrap g8" style={{ marginBottom: 18 }}>
          <button className={'chip' + (!sp.get('category') ? ' on' : '')} onClick={() => setParam('category', null)}>Any</button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              className={'chip' + (sp.get('category') === c.id ? ' on' : '')}
              onClick={() => setParam('category', sp.get('category') === c.id ? null : c.id)}
            >
              {c.icon} {c.label}
            </button>
          ))}
        </div>

        <div className="panel-title">Minimum desk facts</div>
        {[
          { key: 'wifi', label: 'WiFi' },
          { key: 'power', label: 'Power' },
          { key: 'quiet', label: 'Quiet' },
          { key: 'welcome', label: 'Welcome' },
        ].map((axis) => (
          <div className="seg-row" key={axis.key}>
            <span className="name">{axis.label}</span>
            <span className="row g8">
              <button className={'chip' + (!sp.get(axis.key) ? ' on' : '')} style={{ padding: '4px 9px', minHeight: 30 }} onClick={() => setParam(axis.key, null)}>
                Any
              </button>
              <span className="seg">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    className={'seg-btn' + (sp.get(axis.key) === String(n) ? ' on' : '')}
                    onClick={() => setParam(axis.key, String(n))}
                    aria-label={`${axis.label} at least ${n}`}
                  >
                    {n}
                  </button>
                ))}
              </span>
            </span>
          </div>
        ))}

        <div className="panel-title mt16">Rules & access</div>
        <div className="seg-row">
          <span className="name">Free to sit (no purchase)</span>
          <Toggle checked={!!sp.get('free')} onChange={(v) => setParam('free', v ? '1' : null)} label="" />
        </div>
        <div className="seg-row">
          <span className="name">Seats free right now</span>
          <Toggle checked={!!sp.get('live')} onChange={(v) => setParam('live', v ? '1' : null)} label="" />
        </div>
        <div className="seg-row">
          <span className="name">Open now</span>
          <Toggle checked={!!sp.get('open_now')} onChange={(v) => setParam('open_now', v ? '1' : null)} label="" />
        </div>
        <div className="seg-row">
          <span className="name">Step-free access</span>
          <Toggle checked={!!sp.get('step_free')} onChange={(v) => setParam('step_free', v ? '1' : null)} label="" />
        </div>

        <div className="panel-title mt16">Distance</div>
        <div className="row wrap g8">
          {RADII.map((r) => (
            <button key={r.v} className={'chip' + ((sp.get('radius') ?? '1500') === r.v ? ' on' : '')} onClick={() => setParam('radius', r.v)}>
              {r.label}
            </button>
          ))}
        </div>

        <div className="row g8 mt16">
          <button className="btn grow" onClick={() => { setSp(new URLSearchParams(), { replace: true }); setInput(''); }}>
            Reset
          </button>
          <button className="btn primary grow" onClick={() => setFiltersOpen(false)}>
            Show {data?.total ?? 0} place{data?.total === 1 ? '' : 's'}
          </button>
        </div>
      </Sheet>
    </div>
  );
}
