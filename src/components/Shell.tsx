import { Bell, ClipboardList, Crosshair, FilePlus2, LogIn, LogOut, Map, PackagePlus, Radar, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { config } from '../config';
import { useCases, useRepository } from '../hooks/useCases';
import { firebaseAuthConfigured, signInWithGoogle, signOutGoogle, subscribeAuthState } from '../services/firebaseClient';
import type { AuthSessionUser } from '../services/firebaseClient';

const nav = [
  { to: '/', label: 'Case desk', icon: ClipboardList },
  { to: '/report-lost', label: 'Report lost', icon: FilePlus2 },
  { to: '/report-found', label: 'Report found', icon: PackagePlus },
  { to: '/map', label: 'Campus map', icon: Map },
  { to: '/search', label: 'Web search', icon: Search },
  { to: '/precinct', label: 'Precinct admin', icon: ShieldAlert },
];

/** Provides navigation, route focus, and a consistent campus identity. */
export function Shell(): ReactElement {
  const { alerts, syncError } = useCases();
  const { mode, webSearchEnabled } = useRepository();
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  useEffect(() => subscribeAuthState(setUser), []);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <div className="shell">
      <a href="#main-content" className="skip-link" onClick={(event) => {
        event.preventDefault();
        main.current?.focus();
      }}>Skip to content</a>
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="Sherlost home">
          <span className="brand-icon"><Crosshair size={24} aria-hidden="true" /></span>
          <span><strong>Sherlost</strong><small>Lost &amp; Found Detective</small></span>
        </NavLink>
        <nav aria-label="Main navigation">
          <div className="nav-label">Workspace</div>
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}><Icon size={19} aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
        <div className="workspace-display">
          <span className="workspace-icon"><ShieldCheck size={18} aria-hidden="true" /></span>
          <div><strong>{config.campusName}</strong><small>{mode === 'server' ? webSearchEnabled ? 'Gemini enabled' : 'Connected precinct' : 'Local demo'}</small></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span><Radar size={17} aria-hidden="true" />Campus Lost &amp; Found</span>
          <div className="flex items-center gap-3">
            {firebaseAuthConfigured() && (
              user ? (
                <button type="button" className="button button-neutral" onClick={() => { void signOutGoogle(); }}>
                  <LogOut size={16} aria-hidden="true" />Sign out ({user.displayName})
                </button>
              ) : (
                <button type="button" className="button button-primary" onClick={() => { void signInWithGoogle(); }}>
                  <LogIn size={16} aria-hidden="true" />Sign in with Google
                </button>
              )
            )}
            <NavLink className="alert-link" to="/alerts" aria-label={`Match alerts (${alerts.length})`}>
              <Bell size={18} aria-hidden="true" />{alerts.length > 0 && <i />}
            </NavLink>
          </div>
        </header>
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {alerts.length > 0 ? `${alerts.length} campus notifications` : ''}
        </div>
        <main id="main-content" ref={main} tabIndex={-1} className="main-content">{syncError && <p role="status">{syncError}</p>}<Outlet /></main>
        <footer className="site-footer">
          <small>Sherlost · {config.campusName} · Privacy-preserving lost &amp; found coordination</small>
        </footer>
      </div>
    </div>
  );
}
