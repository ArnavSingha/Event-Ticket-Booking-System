import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Calendar, MapPin } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiClient, ApiError } from '../api/client';
import { useAuth } from '../auth/useAuth';
import { StatusBadge } from '../components/StatusBadge';
import { BookingCheckoutStub } from '../components/events/BookingCheckoutStub';
import { CopyCodeButton } from '../components/ui/CopyCodeButton';
import type { BookingItem, EventItem } from '../types/api';
import { getCategoryMeta } from '../utils/categoryMeta';
import { formatDateRange } from '../utils/format';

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
  if (
    !IDEMPOTENCY_KEY_REGEX.test(key) ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_TICKETS_PER_BOOKING
  ) {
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
        <div className="detail-grid" aria-busy="true">
          <div className="card space-y-4">
            <div className="skeleton-shimmer h-5 w-40 rounded-full" />
            <div className="skeleton-shimmer h-9 w-3/4 rounded" />
            <div className="skeleton-shimmer h-20 w-full rounded-xl" />
            <div className="skeleton-shimmer h-24 w-full rounded" />
          </div>
          <div className="card space-y-4">
            <div className="skeleton-shimmer h-8 w-32 rounded" />
            <div className="skeleton-shimmer h-10 w-full rounded" />
            <div className="skeleton-shimmer h-11 w-full rounded" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !event) {
    return (
      <main className="page container">
        <div className="alert alert-error mb-4" role="alert">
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
  const catMeta = getCategoryMeta(event.category);
  const CatIcon = catMeta.Icon;

  return (
    <main className="page container">
      <div className="mb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Events</span>
        </Link>
      </div>

      <div className="detail-grid">
        <section className="card relative overflow-hidden pt-5">
          <div
            className="absolute inset-x-0 top-0 h-1"
            style={{ backgroundColor: catMeta.accentVar }}
            aria-hidden="true"
          />

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={event.status} />
              <span
                className="badge font-medium"
                style={{
                  backgroundColor: catMeta.tintVar,
                  color: catMeta.accentVar,
                  borderColor: 'transparent',
                }}
              >
                <CatIcon size={12} aria-hidden="true" />
                {catMeta.label}
              </span>
              <span className="badge badge-neutral font-mono tracking-tight">{event.eventCode}</span>
            </div>
            {event.eventCode && (
              <CopyCodeButton value={event.eventCode} label="Copy event code" />
            )}
          </div>

          <h1 className="page-title mb-5">{event.title}</h1>

          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-hairline bg-elevated p-3.5">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                <Calendar size={13} className="text-accent" aria-hidden="true" />
                <span>Date &amp; Time</span>
              </div>
              <div className="text-sm font-medium text-ink">
                {formatDateRange(event.startsAt, event.endsAt)}
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-elevated p-3.5">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                <MapPin size={13} className="text-accent" aria-hidden="true" />
                <span>Venue</span>
              </div>
              <div className="text-sm font-medium text-ink">
                {event.venue}, {event.city}
              </div>
            </div>
          </div>

          <div className="border-t border-hairline pt-5">
            <h2 className="mb-2 mt-0 text-base font-semibold tracking-tight text-ink">
              About this event
            </h2>
            <p className="m-0 max-w-prose whitespace-pre-line text-sm leading-relaxed text-ink-muted">
              {event.description}
            </p>
          </div>
        </section>

        <BookingCheckoutStub
          event={event}
          user={user}
          loginFromPath={location.pathname}
          canBook={canBook}
          isStarted={isStarted}
          maxBookable={maxBookable}
          quantity={quantity}
          submitting={submitting}
          isPendingFrozen={isPendingFrozen}
          bookingResult={bookingResult}
          refreshWarning={refreshWarning}
          pendingNotice={pendingNotice}
          bookingError={bookingError}
          onQuantityChange={handleQuantityChange}
          onSubmit={handleBook}
        />
      </div>
    </main>
  );
}
