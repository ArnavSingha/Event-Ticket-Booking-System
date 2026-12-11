import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/StatusBadge';
import type { BookingItem, BookingStatus, PaginationMeta } from '../types/api';
import { formatDateTime, formatMoney } from '../utils/format';

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 0 });
  const [statusFilter, setStatusFilter] = useState<'' | BookingStatus>('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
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

  const handleCancel = async (bookingId: string) => {
    setCancellingId(bookingId);
    setError(null);
    setActionMsg(null);
    try {
      const updated = await apiClient.cancelBooking(bookingId);
      setConfirmingId(null);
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
          <h1 className="page-title">My Bookings</h1>
          <p className="page-subtitle">
            View your reserved tickets, locked booking prices, and manage upcoming cancellations.
          </p>
        </div>

        <div className="field min-w-[180px]">
          <label htmlFor="booking-status-filter">Status</label>
          <select
            id="booking-status-filter"
            className="select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | BookingStatus);
              setPage(1);
            }}
          >
            <option value="">All Bookings</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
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
        <div className="card">Loading your bookings...</div>
      ) : bookings.length === 0 ? (
        <div className="card py-10 px-4 text-center">
          <p className="mb-4 mt-0 text-slate-600">
            No bookings found.
          </p>
          <Link to="/" className="btn btn-primary">
            Explore Events
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {bookings.map((booking) => {
            const eventStartMs = booking.event ? new Date(booking.event.startsAt).getTime() : 0;
            const canCancel = booking.status === 'CONFIRMED' && eventStartMs > Date.now();

            return (
              <article key={booking.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <code className="font-mono text-sm font-bold">
                        {booking.bookingCode}
                      </code>
                      {booking.event?.eventCode && (
                        <span className="badge badge-neutral font-mono tracking-tight">
                          {booking.event.eventCode}
                        </span>
                      )}
                      <StatusBadge status={booking.status} />
                    </div>

                    <h2 className="mb-1 mt-0 text-lg font-bold">
                      {booking.event ? (
                        <Link to={`/events/${booking.event.id}`} className="underline">
                          {booking.event.title}
                        </Link>
                      ) : (
                        'Event'
                      )}
                    </h2>

                    {booking.event && (
                      <p className="m-0 text-sm text-slate-600">
                        {booking.event.venue}, {booking.event.city} ·{' '}
                        {formatDateTime(booking.event.startsAt)}
                      </p>
                    )}

                    <p className="mb-0 mt-2 text-xs text-slate-500">
                      Booked on {formatDateTime(booking.createdAt)} · Price snapshot locked at purchase
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="tabular-nums text-lg font-bold">
                      {formatMoney(booking.totalPriceCents, booking.currency)}
                    </div>
                    <div className="tabular-nums text-sm text-slate-600">
                      {booking.quantity} × {formatMoney(booking.unitPriceCents, booking.currency)}
                    </div>

                    {canCancel && (
                      <div className="mt-3">
                        {confirmingId === booking.id ? (
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={cancellingId === booking.id}
                              onClick={() => void handleCancel(booking.id)}
                            >
                              {cancellingId === booking.id ? 'Cancelling...' : 'Confirm Cancel'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setConfirmingId(null)}
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirmingId(booking.id)}
                          >
                            Cancel Booking
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}
    </main>
  );
}
