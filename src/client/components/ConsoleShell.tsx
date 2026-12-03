import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Icon, type IconName } from './ui';

export interface NavItem { to: string; label: string; icon?: IconName; end?: boolean }

export function ConsoleShell({
  nav, title, subtitle, actions, children,
}: {
  nav: NavItem[]; title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="console-shell">
      <aside className="sidebar">
        <Link to="/" className="wordmark" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="mark" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
              <path d="M4 16h16M6 16v4M18 16v4M7 12h10" />
              <circle cx="12" cy="6" r="2.6" />
            </svg>
          </span>
          Perch
        </Link>
        <nav className="sidenav">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              {n.icon && <Icon name={n.icon} size={16} />} {n.label}
            </NavLink>
          ))}
        </nav>
        <div style={{ marginTop: 24, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
          <Link to="/" className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            ← Back to the app
          </Link>
        </div>
      </aside>

      <main className="console-main">
        <div className="console-head">
          <div>
            <h1 style={{ fontSize: 21 }}>{title}</h1>
            {subtitle && <p className="small muted mt8">{subtitle}</p>}
          </div>
          {actions && <div className="right row g8">{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}
