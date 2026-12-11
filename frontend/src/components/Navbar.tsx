import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <NavLink to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            S
          </span>
          <span>StagePass</span>
        </NavLink>

        <nav className="nav-links" aria-label="Main navigation">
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

          {user ? (
            <>
              <span className="badge badge-neutral" title={user.email}>
                {user.name} · {user.role}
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
      </div>
    </header>
  );
}
