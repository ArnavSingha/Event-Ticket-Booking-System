import type { FormEvent } from 'react';
import { Minus, Plus, ShieldCheck, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AuthUser, BookingItem, EventItem } from '../../types/api';
import { formatMoney } from '../../utils/format';
import { ConfirmedBookingPass } from './ConfirmedBookingPass';

interface BookingCheckoutStubProps {
  event: EventItem;
  user: AuthUser | null;
  loginFromPath: string;
  canBook: boolean;
  isStarted: boolean;
  maxBookable: number;
  quantity: number;
  submitting: boolean;
  isPendingFrozen: boolean;
  bookingResult: BookingItem | null;
  refreshWarning: string | null;
  pendingNotice: string | null;
  bookingError: string | null;
  onQuantityChange: (next: number) => void;
  onSubmit: (e: FormEvent) => void;
}

export function BookingCheckoutStub({
  event,
  user,
  loginFromPath,
  canBook,
  isStarted,
  maxBookable,
  quantity,
  submitting,
  isPendingFrozen,
  bookingResult,
  refreshWarning,
  pendingNotice,
  bookingError,
  onQuantityChange,
  onSubmit,
}: BookingCheckoutStubProps) {
  const bookedPct =
    event.totalSeats > 0
      ? Math.min(100, Math.round((event.bookedSeats / event.totalSeats) * 100))
      : 0;

  return (
    <aside className="card overflow-hidden lg:sticky lg:top-24">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Standard Admission
          </div>
          <div className="display-num mt-0.5 text-3xl font-semibold text-ink">
            {formatMoney(event.priceCents, event.currency)}
          </div>
        </div>
        <span className="text-xs text-ink-muted">per ticket</span>
      </div>

      <div className="mb-5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span
            className={`badge tabular-nums ${
              event.availableSeats > 0 ? 'badge-success' : 'badge-danger'
            }`}
          >
            {event.availableSeats > 0
              ? `${event.availableSeats} of ${event.totalSeats} seats left`
              : 'Sold Out'}
          </span>
          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
            {bookedPct}% booked
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${bookedPct}%`,
              backgroundColor:
                event.availableSeats > 0 ? 'var(--accent-primary)' : 'var(--danger-text)',
            }}
          />
        </div>
      </div>

      {bookingResult && <ConfirmedBookingPass booking={bookingResult} />}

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
        <div className="ticket-perforation pt-4">
          <div className="alert alert-info">
            <p className="mb-3 mt-0 font-medium">Sign in to reserve seats for this event.</p>
            <Link
              to="/login"
              state={{ from: loginFromPath }}
              className="btn btn-primary w-full"
            >
              Log in to Book
            </Link>
          </div>
        </div>
      ) : !canBook ? (
        <div className="ticket-perforation space-y-3 pt-4">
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
        <form onSubmit={onSubmit} className="ticket-perforation flex flex-col gap-4 pt-4">
          <div className="field">
            <label htmlFor="ticket-quantity">Ticket quantity</label>
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label="Decrease seats"
                className="btn btn-secondary h-10 w-10 shrink-0 p-0"
                disabled={submitting || isPendingFrozen || quantity <= 1}
                onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
              >
                <Minus size={14} aria-hidden="true" />
              </button>

              <select
                id="ticket-quantity"
                className="select tabular-nums min-w-0 flex-1 text-center font-medium"
                disabled={submitting || isPendingFrozen}
                value={quantity}
                onChange={(e) => onQuantityChange(Number(e.target.value))}
              >
                {Array.from({ length: maxBookable }, (_, idx) => idx + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'ticket' : 'tickets'}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-label="Increase seats"
                className="btn btn-secondary h-10 w-10 shrink-0 p-0"
                disabled={submitting || isPendingFrozen || quantity >= maxBookable}
                onClick={() => onQuantityChange(Math.min(maxBookable, quantity + 1))}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-elevated p-3.5">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span className="tabular-nums">
                {quantity} × {formatMoney(event.priceCents, event.currency)}
              </span>
              <span>Instant confirmation</span>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t border-hairline pt-2">
              <span className="text-sm font-semibold text-ink">Total</span>
              <span className="display-num text-xl font-semibold text-ink">
                {formatMoney(event.priceCents * quantity, event.currency)}
              </span>
            </div>
          </div>

          <button type="submit" className="btn btn-primary w-full py-2.5" disabled={submitting}>
            <Ticket size={15} aria-hidden="true" />
            {submitting
              ? 'Reserving seats...'
              : `Book ${quantity} ${quantity === 1 ? 'Ticket' : 'Tickets'}`}
          </button>

          <p className="m-0 flex items-center justify-center gap-1.5 text-center text-xs text-ink-muted">
            <ShieldCheck size={14} className="text-success" aria-hidden="true" />
            <span>Atomic seat lock &amp; price snapshot protection</span>
          </p>
        </form>
      )}
    </aside>
  );
}
