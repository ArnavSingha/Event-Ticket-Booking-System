import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import { BookingPassCard } from '../components/bookings/BookingPassCard';
import type { BookingItem, BookingStatus, PaginationMeta } from '../types/api';

const STATUS_TABS: Array<{ value: '' | BookingStatus; label: string }> = [
  { value: '', label: 'All Bookings' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 0 });
  const [statusFilter, setStatusFilter] = useState<'' | BookingStatus>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const requestIdRef = useRef(0);

  const loadBookings = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getMyBookings({ status: statusFilter, page });
      if (reqId !== requestIdRef.current) return;
      if (res.items.length === 0 && page > 1 && res.meta.totalPages > 0) {
        setPage(res.meta.totalPages);
        return;
      }
      setBookings(res.items);
      setMeta(res.meta);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load bookings.');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [statusFilter, page]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleStatusChange = (nextStatus: '' | BookingStatus) => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const handleCancel = async (bookingId: string) => {
    setCancellingId(bookingId);
    setError(null);
    setActionMsg(null);
    try {
      const updated = await apiClient.cancelBooking(bookingId);
      setActionMsg(`Booking ${updated.bookingCode} cancelled and seats restored.`);
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">
            <span className="page-eyebrow-dot" aria-hidden="true" />
            Ticket Wallet
          </span>
          <h1 className="page-title">My Bookings</h1>
          <p className="page-subtitle">
            View your reserved tickets, locked booking prices, and manage upcoming cancellations.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div
            role="tablist"
            aria-label="Filter bookings"
            className="inline-flex rounded-xl border border-hairline bg-surface p-1"
          >
            {STATUS_TABS.map((tab) => {
              const selected = statusFilter === tab.value;
              return (
                <button
                  key={tab.label}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleStatusChange(tab.value)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-accent text-on-accent'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="field min-w-[160px]">
            <label htmlFor="booking-status-filter">Status</label>
            <select
              id="booking-status-filter"
              className="select"
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value as '' | BookingStatus)}
            >
              {STATUS_TABS.map((tab) => (
                <option key={tab.label} value={tab.value}>
                  {tab.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {actionMsg && (
        <div className="alert alert-success mb-4" role="status">
          {actionMsg}
        </div>
      )}

      {error && (
        <div className="alert alert-error mb-4" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          {[1, 2].map((n) => (
            <div key={n} className="card space-y-3">
              <div className="skeleton-shimmer h-5 w-48 rounded-full" />
              <div className="skeleton-shimmer h-6 w-72 rounded" />
              <div className="skeleton-shimmer h-4 w-60 rounded" />
            </div>
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="card py-12 px-4 text-center">
          <p className="mb-4 mt-0 text-ink-muted">No bookings found.</p>
          <Link to="/" className="btn btn-primary">
            Explore Events
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {bookings.map((booking) => (
            <BookingPassCard
              key={booking.id}
              booking={booking}
              isCancelling={cancellingId === booking.id}
              onCancel={(id) => void handleCancel(id)}
            />
          ))}

          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}
    </main>
  );
}
