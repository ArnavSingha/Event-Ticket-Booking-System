import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Calendar, CheckCircle2, MapPin, XCircle } from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import { useAuth } from '../auth/useAuth';
import { StatusBadge } from '../components/StatusBadge';
import type { BookingItem, EventItem } from '../types/api';
import { formatDateRange, formatMoney } from '../utils/format';

const MAX_TICKETS_PER_BOOKING = 10;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

interface PendingBookingIntent {
  key: string;
  quantity: number;
}

function pendingStorageKey(userId: string, eventId: string): string {
  return `stagepass_pending_booking:${userId}:${eventId}`;
}

function clearPendingBooking(userId: string, eventId: string): void {
  try {
    sessionStorage.removeItem(pendingStorageKey(userId, eventId));
  } catch {
    // Ignore storage errors on clear
  }
}

function readPendingBooking(userId: string | undefined, eventId: string): PendingBookingIntent | null {
  if (!userId) return null;
  const storageKey = pendingStorageKey(userId, eventId);
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingBookingIntent>;
    if (
      typeof parsed.key === 'string' &&
      IDEMPOTENCY_KEY_REGEX.test(parsed.key) &&
      typeof parsed.quantity === 'number' &&
      Number.isInteger(parsed.quantity) &&
      parsed.quantity >= 1 &&
      parsed.quantity <= MAX_TICKETS_PER_BOOKING
    ) {
      return { key: parsed.key, quantity: parsed.quantity };
    }
    clearPendingBooking(userId, eventId);
    return null;
  } catch {
    clearPendingBooking(userId, eventId);
    return null;
  }
}

function writePendingBooking(
  userId: string,
  eventId: string,
  key: string,
  quantity: number,
): { ok: true } | { ok: false; error: string } {
  if (!IDEMPOTENCY_KEY_REGEX.test(key) || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    return {
      ok: false,
      error: 'Invalid booking recovery state. Please reload the page and try again.',
    };
  }
  try {
    const storageKey = pendingStorageKey(userId, eventId);
    const payload = JSON.stringify({ key, quantity });
    sessionStorage.setItem(storageKey, payload);
    const verified = sessionStorage.getItem(storageKey);
    if (verified !== payload) {
      return {
        ok: false,
        error:
          'Unable to verify saved booking recovery state in session storage. Booking was not sent.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Unable to persist recovery key in session storage. Enable session storage and try again — booking was not sent.',
    };
  }
}

export function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const userId = user?.id;
  const location = useLocation();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [quantity, setQuantity] = useState<number>(() => {
    if (!id || !userId) return 1;
    return readPendingBooking(userId, id)?.quantity ?? 1;
  });
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(() => {
    if (!id || !userId) return null;
    return readPendingBooking(userId, id)
      ? 'Previous booking attempt was interrupted. Retrying will reuse your saved idempotency key.'
      : null;
  });
  const [bookingResult, setBookingResult] = useState<BookingItem | null>(null);
  const [isPendingFrozen, setIsPendingFrozen] = useState<boolean>(() =>
    Boolean(id && userId && readPendingBooking(userId, id)),
  );

  const idempotencyKeyRef = useRef<string>(
    (id && userId && readPendingBooking(userId, id)?.key) || crypto.randomUUID(),
  );

  const loadRequestIdRef = useRef(0);
  const bookingOpGenRef = useRef(0);
  const currentUserIdRef = useRef<string | undefined>(userId);
  const currentEventIdRef = useRef<string | undefined>(id);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadEvent = useCallback(async () => {
    if (!id) return;
    const reqId = ++loadRequestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getEvent(id);
      if (reqId !== loadRequestIdRef.current) return;
      setEvent(data);
    } catch (err) {
      if (reqId !== loadRequestIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load event details.');
    } finally {
      if (reqId === loadRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  useEffect(() => {
    currentUserIdRef.current = userId;
    currentEventIdRef.current = id;
    bookingOpGenRef.current += 1;
    setSubmitting(false);

    if (!id) return;
    setBookingResult(null);
    setBookingError(null);
    setRefreshWarning(null);
    if (!userId) {
      idempotencyKeyRef.current = crypto.randomUUID();
      setQuantity(1);
      setIsPendingFrozen(false);
      setPendingNotice(null);
      return;
    }
    const pending = readPendingBooking(userId, id);
    if (pending) {
      idempotencyKeyRef.current = pending.key;
      setQuantity(pending.quantity);
      setIsPendingFrozen(true);
      setPendingNotice(
        'Previous booking attempt was interrupted. Retrying will reuse your saved idempotency key.',
      );
    } else {
      idempotencyKeyRef.current = crypto.randomUUID();
      setQuantity(1);
      setIsPendingFrozen(false);
      setPendingNotice(null);
    }
  }, [id, userId]);

  useEffect(() => {
    if (!event || isPendingFrozen) return;
    const cap = Math.max(1, Math.min(MAX_TICKETS_PER_BOOKING, event.availableSeats));
    setQuantity((prev) => (prev > cap ? cap : prev));
  }, [event, isPendingFrozen]);

  const handleQuantityChange = (nextQuantity: number) => {
    if (isPendingFrozen || submitting) {
      return;
    }
    setQuantity(nextQuantity);
    if (id && userId) {
      clearPendingBooking(userId, id);
      idempotencyKeyRef.current = crypto.randomUUID();
      setPendingNotice(null);
    }
  };

  const handleBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!event || !userId) return;
    setBookingError(null);
    setRefreshWarning(null);

    const opUserId = userId;
    const opEventId = event.id;
    const opGen = ++bookingOpGenRef.current;
    const isCurrentOperation = () =>
      mountedRef.current &&
      bookingOpGenRef.current === opGen &&
      currentUserIdRef.current === opUserId &&
      currentEventIdRef.current === opEventId;

    const pending = readPendingBooking(opUserId, opEventId);
    const effectiveQuantity = pending ? pending.quantity : quantity;
    const activeKey = pending ? pending.key : idempotencyKeyRef.current;

    const persistResult = writePendingBooking(opUserId, opEventId, activeKey, effectiveQuantity);
    if (!persistResult.ok) {
      setBookingError(persistResult.error);
      return;
    }

    setSubmitting(true);
    let booking: BookingItem;
    try {
      booking = await apiClient.createBooking({
        eventId: opEventId,
        quantity: effectiveQuantity,
        idempotencyKey: activeKey,
      });
      if (!isCurrentOperation()) {
        return;
      }
      // Clear ONLY when the currently relevant operation completes definitively.
      clearPendingBooking(opUserId, opEventId);
      idempotencyKeyRef.current = crypto.randomUUID();
      setIsPendingFrozen(false);
      setPendingNotice(null);
      setBookingResult(booking);
    } catch (err) {
      if (!isCurrentOperation()) {
        return;
      }
      const isDefinitiveClientRejection =
        err instanceof ApiError && err.status >= 400 && err.status < 500;
      if (isDefinitiveClientRejection) {
        clearPendingBooking(opUserId, opEventId);
        idempotencyKeyRef.current = crypto.randomUUID();
        setIsPendingFrozen(false);
        setPendingNotice(null);
        setBookingError(err.message);
      } else {
        setIsPendingFrozen(true);
        setPendingNotice(
          'Booking request outcome was uncertain. Your idempotency key and quantity are locked so retrying will not duplicate your booking.',
        );
        setBookingError(
          err instanceof ApiError
            ? err.message
            : 'Network error while booking. You can safely retry.',
        );
      }
      setSubmitting(false);
      return;
    }

    try {
      const refreshed = await apiClient.getEvent(opEventId);
      if (!isCurrentOperation()) {
        return;
      }
      setEvent(refreshed);
      const nextCap = Math.max(1, Math.min(MAX_TICKETS_PER_BOOKING, refreshed.availableSeats));
      setQuantity((prev) => Math.min(prev, nextCap));
    } catch {
      if (!isCurrentOperation()) {
        return;
      }
      const deltaBooked = booking.status === 'CONFIRMED' ? effectiveQuantity : 0;
      setEvent((prev) =>
        prev
          ? {
              ...prev,
              bookedSeats: prev.bookedSeats + deltaBooked,
              availableSeats: Math.max(0, prev.availableSeats - deltaBooked),
            }
          : prev,
      );
      setRefreshWarning(
        booking.status === 'CONFIRMED'
          ? 'Your booking is confirmed, though live seat counts could not be refreshed right now.'
          : 'Live seat counts could not be refreshed right now.',
      );
    } finally {
      if (isCurrentOperation()) {
        setSubmitting(false);
      }
    }
  };

  if (loading) {
    return (
      <main className="page container">
        <div className="card">Loading event details...</div>
      </main>
    );
  }

  if (error || !event) {
    return (
      <main className="page container">
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error ?? 'Event not found.'}
        </div>
        <Link to="/" className="btn btn-secondary">
          Back to Events
        </Link>
      </main>
    );
  }

  const isStarted = new Date(event.startsAt).getTime() <= Date.now();
  const canBook = event.status === 'PUBLISHED' && !isStarted && event.availableSeats > 0;
  const maxBookable = Math.max(1, Math.min(MAX_TICKETS_PER_BOOKING, event.availableSeats));
  const isResultCancelled = bookingResult?.status === 'CANCELLED';

  return (
    <main className="page container">
      <div className="mb-4">
        <Link to="/" className="text-sm text-slate-600 hover:underline">
          ← Back to Events
        </Link>
      </div>

      <div className="detail-grid">
        <section className="card">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={event.status} />
            <span className="badge badge-neutral">{event.category}</span>
            <span className="badge badge-neutral font-mono tracking-tight">{event.eventCode}</span>
          </div>

          <h1 className="page-title mb-3">
            {event.title}
          </h1>

          <div className="mb-5 flex flex-col gap-1.5 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Calendar size={16} aria-hidden="true" />
              {formatDateRange(event.startsAt, event.endsAt)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={16} aria-hidden="true" />
              {event.venue}, {event.city}
            </span>
          </div>

          <h2 className="mb-2 mt-5 text-base font-bold">About this event</h2>
          <p className="m-0 whitespace-pre-line text-slate-600">
            {event.description}
          </p>
        </section>

        <aside className="card">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="tabular-nums text-2xl font-bold">
              {formatMoney(event.priceCents, event.currency)}
            </span>
            <span className="text-sm text-slate-600">per ticket</span>
          </div>

          <p className="tabular-nums mb-5 mt-0 text-sm">
            <span
              className={`badge ${event.availableSeats > 0 ? 'badge-success' : 'badge-danger'}`}
            >
              {event.availableSeats > 0
                ? `${event.availableSeats} of ${event.totalSeats} seats left`
                : 'Sold Out'}
            </span>
          </p>

          {bookingResult && (
            <div
              className={`alert mb-4 ${isResultCancelled ? 'alert-error' : 'alert-success'}`}
              role="status"
            >
              <div className="flex items-center gap-1.5 font-bold">
                {isResultCancelled ? (
                  <>
                    <XCircle size={16} aria-hidden="true" />
                    Booking Cancelled
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    Booking Confirmed
                  </>
                )}
              </div>
              <p className="mb-0 mt-1.5 text-sm">
                Reference: <strong className="tabular-nums">{bookingResult.bookingCode}</strong>
                <br />
                {isResultCancelled ? (
                  <>This booking was previously cancelled and is no longer active.</>
                ) : (
                  <>
                    Booked Total:{' '}
                    {formatMoney(bookingResult.totalPriceCents, bookingResult.currency)} (
                    {bookingResult.quantity} ×{' '}
                    {formatMoney(bookingResult.unitPriceCents, bookingResult.currency)})
                  </>
                )}
              </p>
              <div className="mt-2.5">
                <Link to="/bookings" className="btn btn-secondary btn-sm">
                  View My Bookings
                </Link>
              </div>
            </div>
          )}

          {refreshWarning && (
            <div className="alert alert-info mb-4" role="status">
              {refreshWarning}
            </div>
          )}

          {pendingNotice && (
            <div className="alert alert-info mb-4" role="status">
              {pendingNotice}
            </div>
          )}

          {bookingError && (
            <div className="alert alert-error mb-4" role="alert">
              {bookingError}
            </div>
          )}

          {!user ? (
            <div className="alert alert-info">
              <p className="mb-3 mt-0">Sign in to reserve seats for this event.</p>
              <Link
                to="/login"
                state={{ from: location.pathname }}
                className="btn btn-primary w-full"
              >
                Log in to Book
              </Link>
            </div>
          ) : !canBook ? (
            <div className="space-y-3">
              <div className="alert alert-error">
                {event.status !== 'PUBLISHED'
                  ? `Booking unavailable (${event.status}).`
                  : isStarted
                    ? 'This event has already started.'
                    : 'All tickets are sold out.'}
              </div>
              <button type="button" className="btn btn-primary w-full" disabled>
                {event.status === 'PUBLISHED' && !isStarted && event.availableSeats <= 0
                  ? 'Sold Out — Booking Unavailable'
                  : 'Booking Unavailable'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleBook} className="flex flex-col gap-4">
              <div className="field">
                <label htmlFor="ticket-quantity">Ticket quantity</label>
                <select
                  id="ticket-quantity"
                  className="select tabular-nums"
                  disabled={submitting || isPendingFrozen}
                  value={quantity}
                  onChange={(e) => handleQuantityChange(Number(e.target.value))}
                >
                  {Array.from({ length: maxBookable }, (_, idx) => idx + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'ticket' : 'tickets'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between rounded-md bg-slate-100 p-3">
                <span className="font-semibold">Total</span>
                <span className="tabular-nums text-lg font-bold">
                  {formatMoney(event.priceCents * quantity, event.currency)}
                </span>
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? 'Reserving seats...'
                  : `Book ${quantity} ${quantity === 1 ? 'Ticket' : 'Tickets'}`}
              </button>
            </form>
          )}
        </aside>
      </div>
    </main>
  );
}
