import { CheckCircle2, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BookingItem } from '../../types/api';
import { formatMoney } from '../../utils/format';
import { CopyCodeButton } from '../ui/CopyCodeButton';
import { TicketBarcode } from '../ui/TicketBarcode';

interface ConfirmedBookingPassProps {
  booking: BookingItem;
}

export function ConfirmedBookingPass({ booking }: ConfirmedBookingPassProps) {
  const isCancelled = booking.status === 'CANCELLED';

  return (
    <div
      className={`mb-5 rounded-xl border p-4 ${
        isCancelled
          ? 'border-danger/30 bg-danger-bg text-danger'
          : 'border-success/30 bg-success-bg text-success'
      }`}
      role="status"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          {isCancelled ? (
            <>
              <XCircle size={16} aria-hidden="true" />
              <span>Booking Cancelled</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>Booking Confirmed</span>
            </>
          )}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
          {isCancelled ? 'VOID' : 'ADMIT'}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          Reference:{' '}
          <strong className="tabular-nums font-mono tracking-tight">{booking.bookingCode}</strong>
        </div>
        <CopyCodeButton value={booking.bookingCode} label="Copy booking reference" />
      </div>

      <p className="mb-0 mt-1.5 text-sm">
        {isCancelled ? (
          <>This booking was previously cancelled and is no longer active.</>
        ) : (
          <>
            Booked Total: {formatMoney(booking.totalPriceCents, booking.currency)} (
            {booking.quantity} × {formatMoney(booking.unitPriceCents, booking.currency)})
          </>
        )}
      </p>

      {!isCancelled && (
        <div className="mt-3 border-t border-success/20 pt-2.5">
          <TicketBarcode code={booking.bookingCode} className="text-success" />
        </div>
      )}

      <div className="mt-3">
        <Link to="/bookings" className="btn btn-secondary btn-sm">
          View My Bookings
        </Link>
      </div>
    </div>
  );
}
