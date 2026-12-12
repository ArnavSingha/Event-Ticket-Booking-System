import { Calendar, MapPin, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BookingItem } from '../../types/api';
import { formatDateTime, formatMoney } from '../../utils/format';
import { StatusBadge } from '../StatusBadge';
import { ConfirmActionButton } from '../ui/ConfirmActionButton';
import { CopyCodeButton } from '../ui/CopyCodeButton';
import { TicketBarcode } from '../ui/TicketBarcode';

interface BookingPassCardProps {
  booking: BookingItem;
  isCancelling: boolean;
  onCancel: (bookingId: string) => void;
}

export function BookingPassCard({ booking, isCancelling, onCancel }: BookingPassCardProps) {
  const eventStartMs = booking.event ? new Date(booking.event.startsAt).getTime() : 0;
  const isCancelled = booking.status === 'CANCELLED';
  const canCancel = booking.status === 'CONFIRMED' && eventStartMs > Date.now();

  return (
    <article
      className={`card overflow-hidden p-0 ${isCancelled ? 'opacity-85' : ''}`}
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_250px]">
        {/* Main Ticket Body */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:p-6">
          <div>
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <code className="rounded-md border border-hairline bg-elevated px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                {booking.bookingCode}
              </code>
              {booking.event?.eventCode && (
                <span className="badge badge-neutral font-mono tracking-tight">
                  {booking.event.eventCode}
                </span>
              )}
              <StatusBadge status={booking.status} />
            </div>

            <h2 className="m-0 text-xl font-semibold tracking-tight text-ink">
              {booking.event ? (
                <Link
                  to={`/events/${booking.event.id}`}
                  className="hover:text-accent transition-colors"
                >
                  {booking.event.title}
                </Link>
              ) : (
                'Event'
              )}
            </h2>

            {booking.event && (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} aria-hidden="true" />
                  {booking.event.venue}, {booking.event.city}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={14} aria-hidden="true" />
                  {formatDateTime(booking.event.startsAt)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <ShieldCheck size={14} className="text-success" aria-hidden="true" />
              <span>
                Booked on {formatDateTime(booking.createdAt)} · Price snapshot locked at purchase
              </span>
            </span>
            <TicketBarcode
              code={booking.bookingCode}
              className={isCancelled ? 'opacity-35' : ''}
            />
          </div>
        </div>

        {/* Perforated Ticket Stub */}
        <div className="ticket-stub-divider-v flex flex-col justify-between gap-4 bg-elevated/60 p-5 sm:p-6 md:text-right">
          <div className="flex items-start justify-between gap-2 md:flex-col md:items-end">
            <CopyCodeButton value={booking.bookingCode} label="Copy booking code" />
            <div className="md:mt-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                Total Paid
              </div>
              <div className="display-num text-2xl font-semibold text-ink">
                {formatMoney(booking.totalPriceCents, booking.currency)}
              </div>
              <div className="tabular-nums font-mono text-xs text-ink-muted">
                {booking.quantity} × {formatMoney(booking.unitPriceCents, booking.currency)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {canCancel ? (
              <ConfirmActionButton
                idleLabel="Cancel Booking"
                confirmLabel="Confirm Cancel"
                busyLabel="Cancelling..."
                isBusy={isCancelling}
                onConfirm={() => onCancel(booking.id)}
              />
            ) : isCancelled && booking.cancelledAt ? (
              <span className="font-mono text-[11px] uppercase tracking-wider text-danger">
                Void · {formatDateTime(booking.cancelledAt)}
              </span>
            ) : (
              <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                {booking.quantity} {booking.quantity === 1 ? 'Pass' : 'Passes'}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
