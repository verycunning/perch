import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import type { Venue } from '../../shared/types.ts';
import { api } from '../lib/api';
import { useLocation } from '../lib/session';
import { Icon, LivePill, Spinner } from '../components/ui';
import { distanceLabel, liveSub } from '../lib/format';

// Tile provider is configuration, not code (docs/05). Swap the env var to change
// provider; the OSM fallback is for local development only.
const TILES = import.meta.env.VITE_MAP_TILES_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = import.meta.env.VITE_MAP_ATTRIBUTION ?? '© OpenStreetMap contributors';

const COLORS: Record<string, [string, string]> = {
  seats_free: ['#15803d', '#dcfce7'],
  filling_up: ['#b45309', '#fef3c7'],
  no_seats: ['#b91c1c', '#fee2e2'],
  unknown: ['#475569', '#f1f5f9'],
};

export default function MapPage() {
  const { place } = useLocation();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [items, setItems] = useState<Venue[] | null>(null);
  const [tileError, setTileError] = useState(false);
  const [selected, setSelected] = useState<Venue | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    api<{ items: Venue[] }>(`/venues?lat=${place.lat}&lng=${place.lng}&radius=3000&limit=50&sort=best`, { signal: ctrl.signal })
      .then((r) => setItems(r.items))
      .catch(() => setItems([]));
    return () => ctrl.abort();
  }, [place.lat, place.lng]);

  // Create the map once.
  useEffect(() => {
    let disposed = false;
    (async () => {
      const mod = await import('leaflet');
      const L = (mod as any).default ?? mod;
      if (disposed || !el.current || mapRef.current) return;

      const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([place.lat, place.lng], 15);
      L.tileLayer(TILES, { maxZoom: 19, detectRetina: true, attribution: ATTR }).addTo(map);

      let errors = 0;
      map.on('tileerror', () => { errors += 1; if (errors >= 6) setTileError(true); });

      L.circleMarker([place.lat, place.lng], { radius: 6, color: '#4338ca', fillColor: '#4338ca', fillOpacity: 0.9 })
        .addTo(map)
        .bindTooltip('You are here');

      mapRef.current = map;
      setMapReady(true);
    })();
    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [place.lat, place.lng]);

  // Update pins when results change — or when the async map import finally lands
  // (whichever is last; this used to race and leave the map empty).
  useEffect(() => {
    if (!mapRef.current || !items || !mapReady) return;
    (async () => {
      const mod = await import('leaflet');
      const L = (mod as any).default ?? mod;
      const map = mapRef.current;

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      for (const v of items) {
        const [fg, bg] = COLORS[v.live.state] ?? COLORS.unknown;
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 2px;transform:rotate(45deg);background:${bg};border:2px solid ${fg};box-shadow:0 2px 5px rgb(15 23 42 / .25)"></div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 26],
        });
        const marker = L.marker([v.lat, v.lng], { icon, title: v.name })
          .addTo(map)
          .on('click', () => setSelected(v));
        marker.bindTooltip(v.name, { direction: 'top', offset: [0, -22] });
        markersRef.current.push(marker);
      }
    })();
  }, [items, mapReady]);

  const panTo = (v: Venue) => {
    setSelected(v);
    mapRef.current?.setView([v.lat, v.lng], 17, { animate: true });
  };

  return (
    <div className="container">
      {tileError && (
        <div className="banner error">
          <Icon name="map" size={16} />
          <span className="grow">Map tiles didn’t load. The list below still works.</span>
        </div>
      )}

      <div className="map-wrap mt16">
        {!items && <div className="center" style={{ height: '100%' }}><Spinner dark /></div>}
        <div ref={el} style={{ height: '100%' }} />
      </div>
      <p className="tiny muted mt8">{ATTR} · pins show live seat status</p>

      {selected && (
        <Link to={`/venue/${selected.slug}`} className="card card-link venue-card mt12" style={{ display: 'grid' }}>
          <div className={`thumb ${selected.category}`} aria-hidden="true">📍</div>
          <div>
            <div className="card-title">{selected.name}</div>
            <div className="live-row"><LivePill state={selected.live.state} /><span>{liveSub(selected)}</span></div>
            <div className="tiny muted mt8">{distanceLabel(selected.distance_m)} away</div>
          </div>
        </Link>
      )}

      <div className="panel mt12">
        <div className="between mb8">
          <div className="panel-title" style={{ marginBottom: 0 }}>On the map ({items?.length ?? 0})</div>
          <span className="tiny muted">3 km radius</span>
        </div>
        {(items ?? []).slice(0, 12).map((v) => (
          <button key={v.id} className="kv" style={{ width: '100%', background: 'none', border: 0, borderBottom: '1px solid #f1f5f9', textAlign: 'left', cursor: 'pointer', padding: '9px 0' }} onClick={() => panTo(v)}>
            <span className="row g8" style={{ minWidth: 0 }}>
              <span className="strong small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
              <span className="tiny muted nowrap">{distanceLabel(v.distance_m)}</span>
            </span>
            <LivePill state={v.live.state} small />
          </button>
        ))}
        {items?.length === 0 && <p className="small muted">No venues in this area yet.</p>}
      </div>
    </div>
  );
}
