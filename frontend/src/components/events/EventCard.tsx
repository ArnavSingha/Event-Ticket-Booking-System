import { Calendar, MapPin, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EventItem } from '../../types/api';
import { getCategoryMeta } from '../../utils/categoryMeta';
import { formatDateRange, formatMoney } from '../../utils/format';

interface EventCardProps {
  event: EventItem;
}

export function EventCard({ event }: EventCardProps) {
  const soldOut = event.availableSeats <= 0;
  const isStarted = new Date(event.startsAt).getTime() <= Date.now();
  const unbookable = soldOut || isStarted;
  const catMeta = getCategoryMeta(event.category);
  const CatIcon = catMeta.Icon;

  const startDate = new Date(event.startsAt);
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short' })
    .format(startDate)
    .toUpperCase();
  const dayLabel = String(startDate.getDate()).padStart(2, '0');

  const bookedPct =
    event.totalSeats > 0
      ? Math.min(100, Math.round((event.bookedSeats / event.totalSeats) * 100))
      : 0;
  const lowStock = !unbookable && event.totalSeats > 0 && event.availableSeats / event.totalSeats <= 0.2;

  return (
    <article className="card card-interactive relative flex flex-col justify-between gap-4 overflow-hidden pt-4">
      <div
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ backgroundColor: catMeta.accentVar }}
        aria-hidden="true"
      />

      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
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

          <span
            className={`badge tabular-nums shrink-0 ${
              soldOut
                ? 'badge-danger'
                : isStarted
                  ? 'badge-warning'
                  : lowStock
                    ? 'badge-warning'
                    : 'badge-success'
            }`}
          >
            {soldOut
              ? 'Sold Out'
              : isStarted
                ? 'Started'
                : `${event.availableSeats} of ${event.totalSeats} seats left`}
          </span>
        </div>

        <div className="flex items-start gap-3">
          <div
            className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-hairline bg-elevated py-1.5 text-center"
            aria-hidden="true"
          >
            <span className="font-mono text-[10px] font-medium tracking-wider text-ink-muted">
              {monthLabel}
            </span>
            <span className="display-num text-lg font-semibold leading-tight text-ink">
              {dayLabel}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-lg font-semibold leading-snug tracking-tight text-ink">
              <Link to={`/events/${event.id}`} className="hover:text-accent transition-colors">
                {event.title}
              </Link>
            </h2>
            {event.description && (
              <p className="mb-0 mt-1 line-clamp-2 text-sm text-ink-muted">{event.description}</p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={13} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{formatDateRange(event.startsAt, event.endsAt)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={13} className="shrink-0" aria-hidden="true" />
            <span className="truncate">
              {event.venue}, {event.city}
            </span>
          </span>
        </div>

        <div className="pt-1">
          <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-ink-muted">
            <span className="tabular-nums">{bookedPct}% booked</span>
            <span className="tabular-nums">
              {event.availableSeats} / {event.totalSeats} open
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${bookedPct}%`,
                backgroundColor: soldOut ? 'var(--danger-text)' : catMeta.accentVar,
              }}
            />
          </div>
        </div>
      </div>

      <div className="ticket-perforation flex items-center justify-between gap-2 pt-3.5">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
            Ticket
          </div>
          <span className="display-num text-xl font-semibold text-ink">
            {formatMoney(event.priceCents, event.currency)}
          </span>
        </div>

        {unbookable ? (
          <div className="flex items-center gap-1.5">
            <Link to={`/events/${event.id}`} className="btn btn-secondary btn-sm">
              Details
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled
              aria-label={
                soldOut
                  ? `Book ${event.title} (Sold Out)`
                  : `Book ${event.title} (Event Started)`
              }
            >
              <Ticket size={14} aria-hidden="true" />
              {soldOut ? 'Sold Out' : 'Started'}
            </button>
          </div>
        ) : (
          <Link to={`/events/${event.id}`} className="btn btn-primary btn-sm">
            <Ticket size={14} aria-hidden="true" />
            View &amp; Book
          </Link>
        )}
      </div>
    </article>
  );
}
