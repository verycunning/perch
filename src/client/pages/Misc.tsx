import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Review, Venue } from '../../shared/types.ts';
import { api, ApiError, pendingWrites, flushQueue } from '../lib/api';
import { useAuth, useLocation } from '../lib/session';
import { useToast, Empty, Icon, Spinner } from '../components/ui';
import { VenueCard } from '../components/VenueCard';
import { dayLabel, initials, stars } from '../lib/format';

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

// ------------------------------------------------------------------- saved --

export function Saved() {
  const { place } = useLocation();
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Venue[] | null>(null);
  const [stale, setStale] = useState(false);
  const online = useOnline();

  useEffect(() => {
    if (!user) { setItems([]); return; }
    api<{ items: Venue[] }>(`/me/saved?lat=${place.lat}&lng=${place.lng}`)
      .then((r) => setItems(r.items))
      .catch(() => { setItems([]); setStale(true); });
  }, [user, place.lat, place.lng]);

  if (loading) return <div className="container mt24"><Spinner dark /></div>;

  return (
    <div className="container">
      <h1 className="mt16">Saved</h1>
      <p className="small muted mt8">Kept on this device so they work when the signal doesn’t.</p>

      {!online && (
        <div className="banner">
          <Icon name="clock" size={16} />
          <span><b>Offline.</b> Showing what was saved on this device. Live seat reports need a connection.</span>
        </div>
      )}
      {stale && online && <div className="banner">Couldn’t refresh. Showing the last saved copy.</div>}

      {!user ? (
        <Empty icon="🔖" title="Sign in to save places">
          Saved venues sync with your account and stay available offline. <Link to="/login">Sign in</Link>
        </Empty>
      ) : items === null ? (
        <Spinner dark />
      ) : items.length === 0 ? (
        <Empty icon="🔖" title="Nothing saved yet">
          Tap <b>Save</b> on a venue and it will live here — even on the Tube.
        </Empty>
      ) : (
        <div className="mt12">{items.map((v) => <VenueCard key={v.id} v={v} />)}</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------- me --

export function Me() {
  const { user, loading, signOut, refresh } = useAuth();
  const toast = useToast();
  const online = useOnline();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [queue, setQueue] = useState(pendingWrites().length);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!user) return;
    setName(user.display_name);
    api<{ items: Review[] }>('/me/reviews').then((r) => setReviews(r.items)).catch(() => setReviews([]));
  }, [user]);

  useEffect(() => {
    const onQ = (e: Event) => setQueue((e as CustomEvent).detail as number);
    window.addEventListener('perch:queue', onQ);
    return () => window.removeEventListener('perch:queue', onQ);
  }, []);

  useEffect(() => {
    if (!online) return;
    void flushQueue().then((n) => {
      if (n > 0) { setQueue(0); toast.push(`Sent ${n} queued update${n === 1 ? '' : 's'}.`, { tone: 'ok' }); }
    });
  }, [online, toast]);

  if (loading) return <div className="container mt24"><Spinner dark /></div>;

  if (!user) {
    return (
      <div className="container">
        <Empty icon="👤" title="You’re browsing as a guest">
          Sign in to report seats, leave reviews and save places.
          <div className="mt16"><Link to="/login" className="btn primary">Sign in</Link></div>
        </Empty>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="row g12 mt16">
        <div className="avatar" style={{ width: 48, height: 48, fontSize: 16 }}>{initials(user.display_name)}</div>
        <div>
          <h1 style={{ fontSize: 20 }}>{user.display_name}</h1>
          <div className="small muted">{user.email} · {user.role}</div>
        </div>
      </div>

      {queue > 0 && (
        <div className="banner">
          <Icon name="clock" size={16} />
          <span className="grow">{queue} pending update{queue === 1 ? '' : 's'} waiting for a connection.</span>
          <button className="btn sm" onClick={() => void flushQueue().then(() => setQueue(0))}>Retry</button>
        </div>
      )}

      {(user.role === 'operator' || user.role === 'admin') && (
        <div className="panel mt16">
          <div className="panel-title">Your console</div>
          <Link to="/ops" className="btn block"><Icon name="map" size={16} /> Operator console</Link>
          {user.role === 'admin' && <Link to="/admin" className="btn block mt8"><Icon name="check" size={16} /> Admin console</Link>}
        </div>
      )}

      <div className="panel mt12">
        <div className="panel-title">Display name</div>
        <div className="row g8">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button
            className="btn"
            disabled={name.trim().length < 2 || name === user.display_name}
            onClick={async () => {
              try {
                await api('/me', { method: 'PATCH', body: { display_name: name.trim() } });
                await refresh();
                toast.push('Profile updated.', { tone: 'ok' });
              } catch (e) {
                toast.push(e instanceof ApiError ? e.message : 'Could not update.');
              }
            }}
          >
            Save
          </button>
        </div>
      </div>

      <div className="panel mt12">
        <div className="panel-title">Your reviews {reviews && `(${reviews.length})`}</div>
        {reviews === null ? <Spinner dark /> : reviews.length === 0 ? (
          <p className="small muted">No reviews yet. The first review on a venue is the one that helps most.</p>
        ) : (
          reviews.map((r) => (
            <div className="kv" key={r.id} style={{ display: 'block' }}>
              <div className="between">
                <Link to={`/venue/${(r as any).venue_slug}`} className="strong small">{(r as any).venue_name}</Link>
                <span className="stars">{stars(r.rating)}</span>
              </div>
              <p className="tiny muted mt8">{r.body.slice(0, 140)}{r.body.length > 140 ? '…' : ''}</p>
              <div className="tiny muted mt8">{dayLabel(r.created_at)} · {r.status}</div>
            </div>
          ))
        )}
      </div>

      <button className="btn block mt16" onClick={() => void signOut()}>Sign out</button>
      <p className="disclaimer">
        Perch stores your email and display name. Location is used only for the current search and is never saved to your
        profile. See <Link to="/">the venue list</Link> for what we show publicly.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------- login --

const DEMO = [
  { email: 'maya@perch.demo', label: 'Maya', role: 'user' },
  { email: 'tom@perch.demo', label: 'Tom', role: 'operator' },
  { email: 'priya@perch.demo', label: 'Priya', role: 'operator' },
  { email: 'sam@perch.demo', label: 'Sam', role: 'admin' },
];

export function Login() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const submitForm = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const body = mode === 'login' ? { email, password } : { email, password, display_name: name };
      const r = await api<{ user: any }>(mode === 'login' ? '/auth/login' : '/auth/signup', { method: 'POST', body });
      setUser(r.user);
      toast.push(`Welcome${mode === 'signup' ? '' : ' back'}, ${r.user.display_name.split(' ')[0]}.`, { tone: 'ok' });
      navigate('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields ?? {});
      } else setError('Could not sign in. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 460, paddingTop: 28 }}>
      <h1>{mode === 'login' ? 'Sign in' : 'Create an account'}</h1>
      <p className="small muted mt8">
        {mode === 'login' ? 'Reporting seats and reviewing venues needs an account.' : 'You can browse without one — an account lets you contribute.'}
      </p>

      <form onSubmit={submitForm} className="mt16">
        {mode === 'signup' && (
          <div className="field">
            <span className="label">Display name</span>
            <input className={'input' + (fields.display_name ? ' invalid' : '')} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            {fields.display_name && <div className="error-text">{fields.display_name}</div>}
          </div>
        )}
        <div className="field">
          <span className="label">Email</span>
          <input className={'input' + (fields.email ? ' invalid' : '')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          {fields.email && <div className="error-text">{fields.email}</div>}
        </div>
        <div className="field">
          <span className="label">Password</span>
          <input className={'input' + (fields.password ? ' invalid' : '')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
          {mode === 'signup' && !fields.password && <div className="hint">At least 10 characters. Length beats complexity.</div>}
          {fields.password && <div className="error-text">{fields.password}</div>}
        </div>

        {error && <div className="banner error">{error}</div>}

        <button className="btn primary block" disabled={busy}>
          {busy ? <Spinner /> : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <button className="btn link mt16" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); }}>
        {mode === 'login' ? 'No account? Create one' : 'Already have an account? Sign in'}
      </button>

      <div className="panel mt24">
        <div className="panel-title">Demo accounts · password “perchdemo123”</div>
        <div className="row wrap g8">
          {DEMO.map((d) => (
            <button
              key={d.email}
              className="chip"
              onClick={() => { setMode('login'); setEmail(d.email); setPassword('perchdemo123'); }}
            >
              {d.label} <span className="tiny muted">· {d.role}</span>
            </button>
          ))}
        </div>
        <p className="tiny muted mt12">Tap a chip to fill the form, then sign in. Seeded so the demo is one click from every role.</p>
      </div>
    </div>
  );
}
