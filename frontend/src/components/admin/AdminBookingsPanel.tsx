import { X } from 'lucide-react';
import type { BookingItem, PaginationMeta } from '../../types/api';
import { formatMoney } from '../../utils/format';
import { Pagination } from '../Pagination';
import { StatusBadge } from '../StatusBadge';

export interface SelectedEventBookings {
  eventId: string;
  eventTitle: string;
  bookings: BookingItem[];
  meta: PaginationMeta;
}

interface AdminBookingsPanelProps {
  selection: SelectedEventBookings;
  onClose: () => void;
  onPageChange: (nextPage: number) => void;
}

export function AdminBookingsPanel({
  selection,
  onClose,
  onPageChange,
}: AdminBookingsPanelProps) {
  return (
    <section className="card mb-7 border-2 border-accent/25">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-hairline pb-3">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-tight text-ink">
            Bookings for {selection.eventTitle}
          </h2>
          <p className="m-0 mt-0.5 font-mono text-xs text-ink-muted">
            {selection.meta.total} total records
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          <X size={14} aria-hidden="true" />
          Close
        </button>
      </div>

      {selection.bookings.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">No bookings for this event yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-hairline text-left font-mono text-xs uppercase tracking-wider text-ink-muted">
                <th scope="col" className="p-2.5">
                  Code
                </th>
                <th scope="col" className="p-2.5">
                  Attendee
                </th>
                <th scope="col" className="p-2.5">
                  Qty
                </th>
                <th scope="col" className="p-2.5">
                  Snapshot Total
                </th>
                <th scope="col" className="p-2.5">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {selection.bookings.map((bk) => (
                <tr key={bk.id} className="border-b border-hairline last:border-b-0">
                  <td className="p-2.5 font-mono text-xs font-semibold text-ink">
                    {bk.bookingCode}
                  </td>
                  <td className="p-2.5 text-ink">
                    {bk.user ? `${bk.user.name} (${bk.user.email})` : bk.userId}
                  </td>
                  <td className="p-2.5 tabular-nums">{bk.quantity}</td>
                  <td className="p-2.5 tabular-nums font-medium">
                    {formatMoney(bk.totalPriceCents, bk.currency)}
                  </td>
                  <td className="p-2.5">
                    <StatusBadge status={bk.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination meta={selection.meta} onPageChange={onPageChange} />
        </div>
      )}
    </section>
  );
}
