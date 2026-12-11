import type { BookingStatus, EventStatus } from '../types/api';

export function StatusBadge({ status }: { status: EventStatus | BookingStatus }) {
  const className =
    status === 'PUBLISHED' || status === 'CONFIRMED'
      ? 'badge badge-success'
      : status === 'DRAFT'
        ? 'badge badge-warning'
        : 'badge badge-danger';

  return <span className={className}>{status}</span>;
}
