import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { useAuth } from './auth/useAuth';
import { Navbar } from './components/Navbar';
import { AdminEventsPage } from './pages/AdminEventsPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { BrandSwatchesPage } from './pages/BrandSwatchesPage';
import { EventDetailPage } from './pages/EventDetailPage';
import { EventsPage } from './pages/EventsPage';
import { MyBookingsPage } from './pages/MyBookingsPage';

function SessionRecoveryCard() {
  const { sessionError, retrySession, logout } = useAuth();
  return (
    <main className="page container">
      <div className="card" role="alert">
        <p className="mb-3 mt-0">
          {sessionError ?? 'Unable to verify your session right now.'}
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void retrySession()}>
            Retry session check
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
    </main>
  );
}

function SessionErrorBanner() {
  const { token, user, sessionError, retrySession, logout } = useAuth();
  if (!token || user || !sessionError) return null;
  return (
    <div className="container mt-3">
      <div
        className="alert alert-error flex flex-wrap items-center justify-between gap-3"
        role="alert"
      >
        <span>{sessionError}</span>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void retrySession()}>
            Retry
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, token, isLoading, sessionError } = useAuth();
  if (isLoading) return <div className="page container">Checking session...</div>;
  if (!user && token && sessionError) return <SessionRecoveryCard />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, token, isLoading, sessionError } = useAuth();
  if (isLoading) return <div className="page container">Checking permissions...</div>;
  if (!user && token && sessionError) return <SessionRecoveryCard />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Navbar />
        <SessionErrorBanner />
        <Routes>
          <Route path="/" element={<EventsPage />} />
          <Route path="/events/:id" element={<EventDetailPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/bookings"
            element={
              <RequireAuth>
                <MyBookingsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/events"
            element={
              <RequireAdmin>
                <AdminEventsPage />
              </RequireAdmin>
            }
          />
          {import.meta.env.DEV && <Route path="/_swatches" element={<BrandSwatchesPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
