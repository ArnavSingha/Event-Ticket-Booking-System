import type { EventItem, EventStatus } from '../../types/api';
import { getCategoryMeta } from '../../utils/categoryMeta';
import { formatDateTime } from '../../utils/format';
import { StatusBadge } from '../StatusBadge';
import { ConfirmActionButton } from '../ui/ConfirmActionButton';
import { CopyCodeButton } from '../ui/CopyCodeButton';

interface AdminEventRowProps {
  event: EventItem;
  isBusy: boolean;
  priceInput: string;
  seatInput: string;
  onPriceInputChange: (value: string) => void;
  onSeatInputChange: (value: string) => void;
  onUpdatePrice: () => void;
  onAddSeats: () => void;
  onEdit: () => void;
  onStatusChange: (status: EventStatus) => void;
  onDelete: () => void;
  onInspectBookings: () => void;
}

export function AdminEventRow({
  event,
  isBusy,
  priceInput,
  seatInput,
  onPriceInputChange,
  onSeatInputChange,
  onUpdatePrice,
  onAddSeats,
  onEdit,
  onStatusChange,
  onDelete,
  onInspectBookings,
}: AdminEventRowProps) {
  const catMeta = getCategoryMeta(event.category);
  const CatIcon = catMeta.Icon;
  const bookedPct =
    event.totalSeats > 0
      ? Math.min(100, Math.round((event.bookedSeats / event.totalSeats) * 100))
      : 0;

  return (
    <article className="card relative overflow-hidden pt-4">
      <div
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ backgroundColor: catMeta.accentVar }}
        aria-hidden="true"
      />

      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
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
            {event.eventCode && (
              <CopyCodeButton value={event.eventCode} label={`Copy ${event.eventCode}`} />
            )}
          </div>

          <h3 className="m-0 text-base font-semibold tracking-tight text-ink">{event.title}</h3>
          <p className="m-0 mt-1 text-sm text-ink-muted">
            {event.venue}, {event.city} · {formatDateTime(event.startsAt)}
          </p>

          <div className="mt-3 max-w-md">
            <p className="tabular-nums mb-1.5 mt-0 text-xs text-ink-muted">
              Capacity: <strong className="text-ink">{event.bookedSeats}</strong> booked /{' '}
              <strong className="text-ink">{event.totalSeats}</strong> total ({event.availableSeats}{' '}
              available)
            </p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${bookedPct}%`,
                  backgroundColor: catMeta.accentVar,
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 lg:items-end">
          {event.status !== 'CANCELLED' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  aria-label={`Price ${event.currency} for ${event.title}`}
                  type="number"
                  step="0.01"
                  min="0"
                  className="input tabular-nums w-24 py-1.5 text-sm"
                  value={priceInput}
                  onChange={(e) => onPriceInputChange(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={onUpdatePrice}
                >
                  Save Price
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  aria-label={`Add seats for ${event.title}`}
                  type="number"
                  min="1"
                  placeholder="+Seats"
                  className="input tabular-nums w-24 py-1.5 text-sm"
                  value={seatInput}
                  onChange={(e) => onSeatInputChange(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={onAddSeats}
                >
                  Add Seats
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {event.status !== 'CANCELLED' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={onEdit}
              >
                Edit Details
              </button>
            )}

            {event.status === 'DRAFT' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isBusy}
                onClick={() => onStatusChange('PUBLISHED')}
              >
                Publish
              </button>
            )}

            {event.status !== 'CANCELLED' && (
              <ConfirmActionButton
                idleLabel="Cancel Event"
                confirmLabel="Confirm Cancel Event"
                isBusy={isBusy}
                onConfirm={() => onStatusChange('CANCELLED')}
              />
            )}

            <ConfirmActionButton
              idleLabel="Delete Event"
              confirmLabel="Confirm Delete Event"
              isBusy={isBusy}
              onConfirm={onDelete}
            />

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={onInspectBookings}
            >
              Bookings
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
