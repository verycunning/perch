import { useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, LocationProvider, useAuth, useLocation } from './lib/session';
import { ToastProvider, Icon, useToast, Spinner } from './components/ui';
import Find from './pages/Find';
import VenuePage from './pages/Venue';
import MapPage from './pages/MapPage';
import { Login, Me, Saved } from './pages/Misc';
import { OpsHome, OpsVenue, OpsOffers, OpsReviews } from './pages/Ops';
import { AdminQueue, AdminVenues, AdminUsers, AdminConfig, AdminMetrics } from './pages/Admin';
import { flushQueue } from './lib/api';

// --------------------------------------------------------------- app shell --

function TabBar() {
  const tabs = [
    { to: '/', label: 'Find', icon: 'search' as const, end: true },
    { to: '/map', label: 'Map', icon: 'map' as const },
    { to: '/saved', label: 'Saved', icon: 'bookmark' as const },
    { to: '/me', label: 'You', icon: 'user' as const },
  ];
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <Icon name={t.icon} />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

function InstallBanner() {
  const [deferred, setDeferred] = useState<any>(null);
  const [hidden, setHidden] = useState(() => localStorage.getItem('perch.install.dismissed') === '1');

  useEffect(() => {
    const handler = (e: any) => { e.preventDefault(); setDeferred(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!deferred || hidden) return null;

  return (
    <div className="banner info" style={{ margin: '10px 0 0' }}>
      <span aria-hidden="true">📲</span>
      <span className="grow">Install Perch — it works offline and opens like an app.</span>
      <button
        className="btn sm"
        onClick={async () => {
          deferred.prompt();
          await deferred.userChoice;
          setDeferred(null);
        }}
      >
        Install
      </button>
      <button className="btn sm ghost" onClick={() => { localStorage.setItem('perch.install.dismissed', '1'); setHidden(true); }} aria-label="Dismiss">✕</button>
    </div>
  );
}

function ConsumerShell() {
  const { place, locate, locating } = useLocation();
  const { user } = useAuth();
  const toast = useToast();

  return (
    <div className="app">
      <header className="topbar">
        <div className="container">
          <div className="topbar-inner">
            <Link to="/" className="wordmark" style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="mark" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M4 16h16M6 16v4M18 16v4M7 12h10" />
                  <circle cx="12" cy="6" r="2.6" />
                </svg>
              </span>
              Perch
            </Link>
            <button
              className="locchip"
              onClick={() => void locate().catch(() => toast.push('Location blocked — using central London.'))}
              title="Use my location"
            >
              <Icon name="pin" size={13} /> {locating ? 'Locating…' : place.label}
            </button>
          </div>
          {user && (
            <div className="tiny muted" style={{ marginTop: 6 }}>
              {user.display_name.split(' ')[0]} · {user.role}
              {(user.role === 'operator' || user.role === 'admin') && <> · <Link to="/ops">console</Link></>}
            </div>
          )}
        </div>
      </header>

      <main className="page">
        <InstallBanner />
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}

// ------------------------------------------------------------------- guards --

function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !user) navigate('/login', { replace: true });
  }, [loading, user, navigate]);

  if (loading) return <div className="container mt24"><Spinner dark /></div>;
  if (!user) return null;
  if (!roles.includes(user.role)) {
    return (
      <div className="container">
        <div className="panel mt24">
          <h2>Not your console</h2>
          <p className="small muted mt8">
            This area is for {roles.join(' or ')} accounts. You are signed in as <b>{user.role}</b>.
          </p>
          <div className="mt16 row g8">
            <Link className="btn" to="/">Back to search</Link>
            <Link className="btn" to="/ops">Try the operator console</Link>
          </div>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

// --------------------------------------------------------------------- app ---

export default function App() {
  // Replay queued writes when the connection returns.
  useEffect(() => {
    const flush = () => void flushQueue().catch(() => {});
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
    flush();
    return () => window.removeEventListener('online', flush);
  }, []);

  return (
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <ToastProvider>
            <Routes>
              <Route element={<ConsumerShell />}>
                <Route path="/" element={<Find />} />
                <Route path="/map" element={<MapPage />} />
                <Route path="/venue/:slug" element={<VenuePage />} />
                <Route path="/saved" element={<Saved />} />
                <Route path="/me" element={<Me />} />
                <Route path="/login" element={<Login />} />
              </Route>

              <Route path="/ops" element={<RequireRole roles={['operator', 'admin']}><OpsHome /></RequireRole>} />
              <Route path="/ops/venues/:id" element={<RequireRole roles={['operator', 'admin']}><OpsVenue /></RequireRole>} />
              <Route path="/ops/offers" element={<RequireRole roles={['operator', 'admin']}><OpsOffers /></RequireRole>} />
              <Route path="/ops/reviews" element={<RequireRole roles={['operator', 'admin']}><OpsReviews /></RequireRole>} />

              <Route path="/admin" element={<RequireRole roles={['admin']}><AdminQueue /></RequireRole>} />
              <Route path="/admin/venues" element={<RequireRole roles={['admin']}><AdminVenues /></RequireRole>} />
              <Route path="/admin/users" element={<RequireRole roles={['admin']}><AdminUsers /></RequireRole>} />
              <Route path="/admin/config" element={<RequireRole roles={['admin']}><AdminConfig /></RequireRole>} />
              <Route path="/admin/metrics" element={<RequireRole roles={['admin']}><AdminMetrics /></RequireRole>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
