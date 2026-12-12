import type { BookingStatus, EventStatus } from '../types/api';

const STATUS_STYLE: Record<EventStatus | BookingStatus, { badgeClass: string; dotClass: string }> = {
  PUBLISHED: { badgeClass: 'badge-success', dotClass: 'bg-success' },
  CONFIRMED: { badgeClass: 'badge-success', dotClass: 'bg-success' },
  DRAFT: { badgeClass: 'badge-warning', dotClass: 'bg-warning' },
  CANCELLED: { badgeClass: 'badge-danger', dotClass: 'bg-danger' },
};

export function StatusBadge({ status }: { status: EventStatus | BookingStatus }) {
  const { badgeClass, dotClass } = STATUS_STYLE[status];

  return (
    <span className={`badge font-mono uppercase tracking-wider ${badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {status}
    </span>
  );
}
