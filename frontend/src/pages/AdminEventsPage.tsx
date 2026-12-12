import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronUp, Plus } from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import {
  AdminBookingsPanel,
  type SelectedEventBookings,
} from '../components/admin/AdminBookingsPanel';
import { AdminCreateEventPanel } from '../components/admin/AdminCreateEventPanel';
import {
  AdminEditEventPanel,
  type EditingEventDraft,
} from '../components/admin/AdminEditEventPanel';
import { AdminEventRow } from '../components/admin/AdminEventRow';
import { AdminStatsBar } from '../components/admin/AdminStatsBar';
import type { EventCategory, EventItem, EventStatus, PaginationMeta } from '../types/api';
import { formatMoney, parseExactPriceCents } from '../utils/format';

function defaultDateInput(daysFromNow: number, hoursOffset = 0): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000 + hoursOffset * 3600 * 1000);
  d.setMinutes(0, 0, 0);
  return toLocalDatetimeValue(d.toISOString());
}

function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseIsoRange(
  startInput: string,
  endInput: string,
): { startsAt: string; endsAt: string } | { error: string } {
  const startDate = new Date(startInput);
  const endDate = new Date(endInput);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return { error: 'Enter valid start and end date/time values.' };
  }
  if (endDate.getTime() <= startDate.getTime()) {
    return { error: 'Event end time must be after start time.' };
  }
  return { startsAt: startDate.toISOString(), endsAt: endDate.toISOString() };
}

export function AdminEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(true);

  const [eventCode, setEventCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState<EventCategory>('CONCERT');
  const [startsAt, setStartsAt] = useState(() => defaultDateInput(7));
  const [endsAt, setEndsAt] = useState(() => defaultDateInput(7, 3));
  const [priceDollars, setPriceDollars] = useState('25.00');
  const [currency, setCurrency] = useState<string>('USD');
  const [totalSeats, setTotalSeats] = useState('100');
  const [status, setStatus] = useState<EventStatus>('PUBLISHED');
  const [creating, setCreating] = useState(false);

  const [seatInputs, setSeatInputs] = useState<Record<string, string>>({});
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [editingEvent, setEditingEvent] = useState<EditingEventDraft | null>(null);
  const [selectedEventBookings, setSelectedEventBookings] = useState<SelectedEventBookings | null>(
    null,
  );

  const listRequestIdRef = useRef(0);
  const bookingsRequestIdRef = useRef(0);

  const loadAllEvents = useCallback(async () => {
    const reqId = ++listRequestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listEvents({
        page,
        limit: 20,
        includePast: true,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });
      if (reqId !== listRequestIdRef.current) return;
      if (res.items.length === 0 && page > 1 && res.meta.totalPages > 0) {
        setPage(res.meta.totalPages);
        return;
      }
      setEvents(res.items);
      setMeta(res.meta);
      const initialPrices: Record<string, string> = {};
      res.items.forEach((ev) => {
        initialPrices[ev.id] = (ev.priceCents / 100).toFixed(2);
      });
      setPriceInputs(initialPrices);
    } catch (err) {
      if (reqId !== listRequestIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load admin events.');
    } finally {
      if (reqId === listRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [page]);

  useEffect(() => {
    void loadAllEvents();
  }, [loadAllEvents]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const priceCents = parseExactPriceCents(priceDollars);
    if (priceCents === null) {
      setError('Enter a non-negative ticket price with up to 2 decimal places.');
      return;
    }

    const parsedRange = parseIsoRange(startsAt, endsAt);
    if ('error' in parsedRange) {
      setError(parsedRange.error);
      return;
    }

    setCreating(true);
    setError(null);
    setFeedback(null);

    try {
      await apiClient.createEvent({
        eventCode: eventCode.trim().toUpperCase(),
        title,
        description,
        venue,
        city,
        category,
        startsAt: parsedRange.startsAt,
        endsAt: parsedRange.endsAt,
        priceCents,
        currency,
        totalSeats: Number(totalSeats),
        status,
      });

      setEventCode('');
      setTitle('');
      setDescription('');
      setVenue('');
      setCity('');
      setFeedback('Event created successfully.');
      if (page === 1) {
        await loadAllEvents();
      } else {
        setPage(1);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create event.');
    } finally {
      setCreating(false);
    }
  };

  const openEditForm = (event: EventItem) => {
    const startVal = toLocalDatetimeValue(event.startsAt);
    const endVal = toLocalDatetimeValue(event.endsAt);
    setEditingEvent({
      id: event.id,
      eventCode: event.eventCode,
      title: event.title,
      description: event.description,
      venue: event.venue,
      city: event.city,
      category: event.category,
      currency: event.currency,
      bookedSeats: event.bookedSeats,
      startsAt: startVal,
      endsAt: endVal,
      totalSeats: String(event.totalSeats),
      originalStartsAt: startVal,
      originalEndsAt: endVal,
      originalCurrency: event.currency,
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;

    const scheduleChanged =
      editingEvent.startsAt !== editingEvent.originalStartsAt ||
      editingEvent.endsAt !== editingEvent.originalEndsAt;
    const parsedRange = scheduleChanged
      ? parseIsoRange(editingEvent.startsAt, editingEvent.endsAt)
      : null;
    if (parsedRange && 'error' in parsedRange) {
      setError(parsedRange.error);
      return;
    }

    setBusyEventId(editingEvent.id);
    setError(null);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        eventCode: editingEvent.eventCode.trim().toUpperCase(),
        title: editingEvent.title,
        description: editingEvent.description,
        venue: editingEvent.venue,
        city: editingEvent.city,
        category: editingEvent.category,
        totalSeats: Number(editingEvent.totalSeats),
      };
      if (editingEvent.currency !== editingEvent.originalCurrency) {
        payload.currency = editingEvent.currency;
      }
      if (parsedRange && editingEvent.startsAt !== editingEvent.originalStartsAt) {
        payload.startsAt = parsedRange.startsAt;
      }
      if (parsedRange && editingEvent.endsAt !== editingEvent.originalEndsAt) {
        payload.endsAt = parsedRange.endsAt;
      }

      const updated = await apiClient.updateEvent(editingEvent.id, payload);
      setEditingEvent(null);
      setFeedback(`Updated details for "${updated.title}".`);
      await loadAllEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update event.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleAddSeats = async (eventId: string) => {
    const raw = (seatInputs[eventId] ?? '').trim();
    const qty = Number(raw);
    if (!raw || !Number.isInteger(qty) || qty < 1) {
      setError('Enter a valid positive integer number of seats to add.');
      return;
    }

    setBusyEventId(eventId);
    setError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.addSeats(eventId, qty);
      setSeatInputs((prev) => ({ ...prev, [eventId]: '' }));
      setFeedback(`Added ${qty} seats to "${updated.title}" (Total: ${updated.totalSeats}).`);
      await loadAllEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add seats.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleUpdatePrice = async (eventId: string) => {
    const nextPriceCents = parseExactPriceCents(priceInputs[eventId] ?? '');
    if (nextPriceCents === null) {
      setError('Enter a valid non-negative ticket price with up to 2 decimal places.');
      return;
    }

    setBusyEventId(eventId);
    setError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.updateEvent(eventId, { priceCents: nextPriceCents });
      setFeedback(
        `Updated price of "${updated.title}" to ${formatMoney(updated.priceCents, updated.currency)}. Existing booking snapshots remain unchanged.`,
      );
      await loadAllEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update price.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleStatusChange = async (eventId: string, nextStatus: EventStatus) => {
    setBusyEventId(eventId);
    setError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.updateEvent(eventId, { status: nextStatus });
      if (nextStatus === 'CANCELLED' && editingEvent?.id === eventId) {
        setEditingEvent(null);
      }
      setFeedback(`Event "${updated.title}" transitioned to ${updated.status}.`);
      await loadAllEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to change event status.');
    } finally {
      setBusyEventId(null);
    }
  };

  const loadEventBookings = async (eventId: string, eventTitle: string, targetPage = 1) => {
    const reqId = ++bookingsRequestIdRef.current;
    setError(null);
    try {
      const res = await apiClient.getEventBookings(eventId, targetPage);
      if (reqId !== bookingsRequestIdRef.current) return;
      setSelectedEventBookings({
        eventId,
        eventTitle,
        bookings: res.items,
        meta: res.meta,
      });
    } catch (err) {
      if (reqId !== bookingsRequestIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Failed to load event bookings.');
    }
  };

  const handleDeleteEvent = async (event: EventItem) => {
    setBusyEventId(event.id);
    setError(null);
    setFeedback(null);
    try {
      await apiClient.deleteEvent(event.id);
      if (editingEvent?.id === event.id) {
        setEditingEvent(null);
      }
      if (selectedEventBookings?.eventId === event.id) {
        setSelectedEventBookings(null);
      }
      setFeedback(`Deleted event "${event.title}" (${event.eventCode}).`);
      await loadAllEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete event.');
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">
            <span className="page-eyebrow-dot" aria-hidden="true" />
            Operations
          </span>
          <h1 className="page-title">Admin Event Console</h1>
          <p className="page-subtitle">
            Create events with unique event codes, edit schedules and details, manage seat capacities, delete unused events, and inspect bookings.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setCreateOpen((prev) => !prev)}
        >
          {createOpen ? (
            <>
              <ChevronUp size={14} aria-hidden="true" />
              Hide Create Form
            </>
          ) : (
            <>
              <Plus size={14} aria-hidden="true" />
              New Event
            </>
          )}
        </button>
      </div>

      <AdminStatsBar events={events} totalEventsCount={meta.total} />

      {feedback && (
        <div className="alert alert-success mb-4" role="status">
          {feedback}
        </div>
      )}

      {error && (
        <div className="alert alert-error mb-4" role="alert">
          {error}
        </div>
      )}

      {createOpen && (
        <AdminCreateEventPanel
          eventCode={eventCode}
          title={title}
          description={description}
          venue={venue}
          city={city}
          category={category}
          startsAt={startsAt}
          endsAt={endsAt}
          priceDollars={priceDollars}
          currency={currency}
          totalSeats={totalSeats}
          status={status}
          creating={creating}
          onEventCode={setEventCode}
          onTitle={setTitle}
          onDescription={setDescription}
          onVenue={setVenue}
          onCity={setCity}
          onCategory={setCategory}
          onStartsAt={setStartsAt}
          onEndsAt={setEndsAt}
          onPriceDollars={setPriceDollars}
          onCurrency={setCurrency}
          onTotalSeats={setTotalSeats}
          onStatus={setStatus}
          onSubmit={handleCreate}
        />
      )}

      {editingEvent && (
        <AdminEditEventPanel
          draft={editingEvent}
          isBusy={busyEventId === editingEvent.id}
          onChange={setEditingEvent}
          onClose={() => setEditingEvent(null)}
          onSubmit={handleSaveEdit}
        />
      )}

      {selectedEventBookings && (
        <AdminBookingsPanel
          selection={selectedEventBookings}
          onClose={() => setSelectedEventBookings(null)}
          onPageChange={(nextPage) =>
            void loadEventBookings(
              selectedEventBookings.eventId,
              selectedEventBookings.eventTitle,
              nextPage,
            )
          }
        />
      )}

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-lg font-semibold tracking-tight text-ink">Managed Events</h2>
          <span className="badge badge-neutral font-mono tabular-nums">{meta.total} total</span>
        </div>

        {loading ? (
          <div className="card space-y-3" aria-busy="true">
            <div className="skeleton-shimmer h-5 w-44 rounded-full" />
            <div className="skeleton-shimmer h-6 w-72 rounded" />
            <div className="skeleton-shimmer h-3 w-full rounded-full" />
          </div>
        ) : events.length === 0 ? (
          <div className="card py-10 text-center text-ink-muted">
            No events created yet. Use the form above to add your first event.
          </div>
        ) : (
          <>
            {events.map((event) => (
              <AdminEventRow
                key={event.id}
                event={event}
                isBusy={busyEventId === event.id}
                priceInput={priceInputs[event.id] ?? ''}
                seatInput={seatInputs[event.id] ?? ''}
                onPriceInputChange={(val) =>
                  setPriceInputs((prev) => ({ ...prev, [event.id]: val }))
                }
                onSeatInputChange={(val) =>
                  setSeatInputs((prev) => ({ ...prev, [event.id]: val }))
                }
                onUpdatePrice={() => void handleUpdatePrice(event.id)}
                onAddSeats={() => void handleAddSeats(event.id)}
                onEdit={() => openEditForm(event)}
                onStatusChange={(nextStatus) => void handleStatusChange(event.id, nextStatus)}
                onDelete={() => void handleDeleteEvent(event)}
                onInspectBookings={() => void loadEventBookings(event.id, event.title, 1)}
              />
            ))}

            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </section>
    </main>
  );
}
