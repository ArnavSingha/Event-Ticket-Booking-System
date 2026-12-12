import { useState } from 'react';
import { Menu, Ticket, X } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate('/');
  };

  const closeMenu = () => setMobileOpen(false);

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <NavLink to="/" className="brand" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            <Ticket size={16} strokeWidth={2.2} />
          </span>
          <span>StagePass</span>
        </NavLink>

        {/* Desktop navigation */}
        <nav className="nav-links hidden sm:flex" aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            Events
          </NavLink>

          {user && (
            <NavLink
              to="/bookings"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              My Bookings
            </NavLink>
          )}

          {user?.role === 'ADMIN' && (
            <NavLink
              to="/admin/events"
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Admin Console
            </NavLink>
          )}

          <span className="mx-1 h-4 w-px bg-hairline" aria-hidden="true" />

          {user ? (
            <>
              <span className="badge badge-neutral" title={user.email}>
                <span>{user.name}</span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  · {user.role}
                </span>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink
                to="/login"
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Log in
              </NavLink>
              <NavLink to="/register" className="btn btn-primary btn-sm">
                Sign up
              </NavLink>
            </>
          )}
        </nav>

        {/* Mobile menu trigger */}
        <button
          type="button"
          className="btn btn-secondary btn-sm sm:hidden"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
          <span>Menu</span>
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          className="border-t border-hairline bg-surface px-5 py-4 sm:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex flex-col gap-2">
            <NavLink
              to="/"
              end
              onClick={closeMenu}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              Events
            </NavLink>

            {user && (
              <NavLink
                to="/bookings"
                onClick={closeMenu}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                My Bookings
              </NavLink>
            )}

            {user?.role === 'ADMIN' && (
              <NavLink
                to="/admin/events"
                onClick={closeMenu}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Admin Console
              </NavLink>
            )}

            <div className="my-1 h-px bg-hairline" aria-hidden="true" />

            {user ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="badge badge-neutral" title={user.email}>
                  {user.name} · {user.role}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                  Log out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-1">
                <NavLink to="/login" onClick={closeMenu} className="btn btn-secondary btn-sm flex-1">
                  Log in
                </NavLink>
                <NavLink to="/register" onClick={closeMenu} className="btn btn-primary btn-sm flex-1">
                  Sign up
                </NavLink>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
