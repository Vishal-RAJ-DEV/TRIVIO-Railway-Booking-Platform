import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import useInbox from '../../hooks/useInbox';
import { adminApi } from '../../api/admin.api';

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <path d="M5 25L15 8M12 27L20 10M19 27L25 17" stroke="#FF8A54" strokeWidth="3" strokeLinecap="round" />
        <path d="M7 25H25M10 20H22M13 15H19" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M15 6L19 3L22 6" stroke="#FFB938" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export default function Navbar() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const unread = useInbox(isAuthenticated ? user?.id : null);
  const signOut = useAuthStore((s) => s.signOut);
  const toggle = useRef(null);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [canAccessAdmin, setCanAccessAdmin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    setCanAccessAdmin(false);
    if (!isAuthenticated) {
      return () => { active = false; };
    }
    adminApi.checkAccess()
      .then(() => { if (active) setCanAccessAdmin(true); })
      .catch(() => { if (active) setCanAccessAdmin(false); });
    return () => { active = false; };
  }, [isAuthenticated, user?.id]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
      setMenuOpen(false);
    }
  };

  const linkClass = ({ isActive }) => 'nav-link' + (isActive ? ' nav-link-active' : '');

  return (
    <header className="trivio-nav" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
    }} onKeyDown={event => {
      if (menuOpen && event.key === 'Escape') {
        setMenuOpen(false);
        toggle.current.focus();
      }
    }}>
      <div className="page-container flex h-[76px] items-center justify-between gap-4">
        <Link to="/" className="brand-lockup" onClick={() => setMenuOpen(false)}>
          <BrandMark />
          <span>
            <span className="brand-name">TRIVIO</span>
            <span className="brand-tagline">JOURNEYS ACROSS INDIA</span>
          </span>
          <span className="sr-only">Home</span>
        </Link>

        {unread > 0 && <Link to="/inbox" aria-label={unread + ' unread notifications'}
          className="bg-accent-700 text-white text-xs px-2 py-1 rounded-full ml-auto lg:hidden"
          onClick={() => setMenuOpen(false)}>{unread}</Link>}
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cream-300 text-primary-900 lg:hidden"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          ref={toggle} aria-controls="navigation" aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? '×' : '☰'}
        </button>

        <nav id="navigation" aria-label="Primary" className={menuOpen ? 'absolute left-0 right-0 top-[75px] z-50 flex flex-col gap-2 border-b border-cream-200 bg-white p-4 shadow-soft lg:static lg:flex lg:flex-row lg:items-center lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none' : 'hidden lg:flex lg:flex-row lg:items-center lg:gap-2'}>
          <NavLink to="/" end className={linkClass} onClick={() => setMenuOpen(false)}>Home</NavLink>
          <NavLink to="/search" className={linkClass} onClick={() => setMenuOpen(false)}>Trains</NavLink>
          {isAuthenticated && <NavLink to="/bookings" className={linkClass} onClick={() => setMenuOpen(false)}>My Bookings</NavLink>}
          {isAuthenticated && <NavLink to="/account" className={linkClass} onClick={() => setMenuOpen(false)}>Account</NavLink>}
          {isAuthenticated && <NavLink to="/inbox" className={linkClass} onClick={() => setMenuOpen(false)}>
            Inbox <span role="status">{unread > 0 && <span className="bg-accent-700 text-white text-xs px-2 py-1 rounded-full">
              {unread}<span className="sr-only"> unread notifications</span>
            </span>}</span>
          </NavLink>}
          {isAuthenticated && <NavLink to="/saved" className={linkClass} onClick={() => setMenuOpen(false)}>Saved</NavLink>}
          <NavLink to="/help" className={linkClass} onClick={() => setMenuOpen(false)}>Help</NavLink>
          {canAccessAdmin && <NavLink to="/admin" className={linkClass} onClick={() => setMenuOpen(false)}>Admin</NavLink>}
          {isAuthenticated ? (
            <div className="flex items-center gap-3 border-t border-cream-200 pt-3 lg:border-0 lg:pt-0">
              <button type="button" onClick={handleLogout} disabled={loggingOut} className="nav-cta disabled:opacity-60">
                {loggingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          ) : (
            <Link to="/login" className="nav-cta" onClick={() => setMenuOpen(false)}>Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
