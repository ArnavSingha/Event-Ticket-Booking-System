import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/StatusBadge';
import type { BookingItem, EventCategory, EventItem, EventStatus, PaginationMeta } from '../types/api';
import { formatDateTime, formatMoney, parseExactPriceCents } from '../utils/format';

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

const SUPPORTED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;

export function AdminEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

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
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editingEvent, setEditingEvent] = useState<{
    id: string;
    eventCode: string;
    title: string;
    description: string;
    venue: string;
    city: string;
    category: EventCategory;
    currency: string;
    bookedSeats: number;
    startsAt: string;
    endsAt: string;
    totalSeats: string;
    originalStartsAt: string;
    originalEndsAt: string;
    originalCurrency: string;
  } | null>(null);

  const [selectedEventBookings, setSelectedEventBookings] = useState<{
    eventId: string;
    eventTitle: string;
    bookings: BookingItem[];
    meta: PaginationMeta;
  } | null>(null);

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
      setConfirmCancelId(null);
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
      setConfirmDeleteId(null);
      if (editingEvent?.id === event.id) {
        setEditingEvent(null);
      }
      if (selectedEventBookings?.eventId === event.id) {
        setSelectedEventBookings(null);
      }
      setFeedback(`Deleted event "${event.title}" (${event.eventCode}).`);
      await loadAllEvents();
    } catch (err) {
      setConfirmDeleteId(null);
      setError(err instanceof ApiError ? err.message : 'Failed to delete event.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleInspectBookings = (event: EventItem) => {
    void loadEventBookings(event.id, event.title, 1);
  };

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Event Console</h1>
          <p className="page-subtitle">
            Create events with unique event codes, edit schedules and details, manage seat capacities, delete unused events, and inspect bookings.
          </p>
        </div>
      </div>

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

      <section className="card mb-7">
        <h2 className="mb-4 mt-0 text-lg font-bold">Create New Event</h2>
        <form onSubmit={handleCreate} className="flex flex-col gap-3.5">
          <div className="admin-form-grid">
            <div className="field">
              <label htmlFor="admin-code">Event Code</label>
              <input
                id="admin-code"
                className="input font-mono uppercase"
                required
                minLength={3}
                maxLength={32}
                placeholder="e.g. ROCK-2027"
                value={eventCode}
                onChange={(e) => setEventCode(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-title">Title</label>
              <input
                id="admin-title"
                className="input"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-category">Category</label>
              <select
                id="admin-category"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
              >
                <option value="CONCERT">Concert</option>
                <option value="CONFERENCE">Conference</option>
                <option value="WORKSHOP">Workshop</option>
                <option value="SPORTS">Sports</option>
                <option value="THEATER">Theater</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="admin-venue">Venue</label>
              <input
                id="admin-venue"
                className="input"
                required
                minLength={2}
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-city">City</label>
              <input
                id="admin-city"
                className="input"
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-starts">Starts At</label>
              <input
                id="admin-starts"
                type="datetime-local"
                className="input"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-ends">Ends At</label>
              <input
                id="admin-ends"
                type="datetime-local"
                className="input"
                required
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-price">Price</label>
              <input
                id="admin-price"
                type="number"
                step="0.01"
                min="0"
                className="input"
                required
                value={priceDollars}
                onChange={(e) => setPriceDollars(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-currency">Currency</label>
              <select
                id="admin-currency"
                className="select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {SUPPORTED_CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="admin-seats">Initial Total Seats</label>
              <input
                id="admin-seats"
                type="number"
                min="1"
                className="input"
                required
                value={totalSeats}
                onChange={(e) => setTotalSeats(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="admin-status">Initial Status</label>
              <select
                id="admin-status"
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
              >
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="admin-description">Description</label>
            <textarea
              id="admin-description"
              className="textarea"
              rows={3}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </section>

      {editingEvent && (
        <section className="card mb-7">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="m-0 text-lg font-bold">Edit Event Details</h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setEditingEvent(null)}
            >
              Close
            </button>
          </div>
          <form onSubmit={handleSaveEdit} className="flex flex-col gap-3.5">
            <div className="admin-form-grid">
              <div className="field">
                <label htmlFor="edit-code">Edit Event Code</label>
                <input
                  id="edit-code"
                  className="input font-mono uppercase"
                  required
                  minLength={3}
                  maxLength={32}
                  value={editingEvent.eventCode}
                  onChange={(e) => setEditingEvent({ ...editingEvent, eventCode: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-title">Edit Title</label>
                <input
                  id="edit-title"
                  className="input"
                  required
                  minLength={3}
                  value={editingEvent.title}
                  onChange={(e) => setEditingEvent({ ...editingEvent, title: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-category">Edit Category</label>
                <select
                  id="edit-category"
                  className="select"
                  value={editingEvent.category}
                  onChange={(e) =>
                    setEditingEvent({ ...editingEvent, category: e.target.value as EventCategory })
                  }
                >
                  <option value="CONCERT">Concert</option>
                  <option value="CONFERENCE">Conference</option>
                  <option value="WORKSHOP">Workshop</option>
                  <option value="SPORTS">Sports</option>
                  <option value="THEATER">Theater</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-currency">Edit Currency</label>
                <select
                  id="edit-currency"
                  className="select"
                  disabled={editingEvent.bookedSeats > 0}
                  value={editingEvent.currency}
                  onChange={(e) => setEditingEvent({ ...editingEvent, currency: e.target.value })}
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-seats">Edit Total Seats</label>
                <input
                  id="edit-seats"
                  type="number"
                  min="1"
                  className="input"
                  required
                  value={editingEvent.totalSeats}
                  onChange={(e) => setEditingEvent({ ...editingEvent, totalSeats: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-venue">Edit Venue</label>
                <input
                  id="edit-venue"
                  className="input"
                  required
                  minLength={2}
                  value={editingEvent.venue}
                  onChange={(e) => setEditingEvent({ ...editingEvent, venue: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-city">Edit City</label>
                <input
                  id="edit-city"
                  className="input"
                  required
                  minLength={2}
                  value={editingEvent.city}
                  onChange={(e) => setEditingEvent({ ...editingEvent, city: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-starts">Edit Starts At</label>
                <input
                  id="edit-starts"
                  type="datetime-local"
                  className="input"
                  required
                  value={editingEvent.startsAt}
                  onChange={(e) => setEditingEvent({ ...editingEvent, startsAt: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-ends">Edit Ends At</label>
                <input
                  id="edit-ends"
                  type="datetime-local"
                  className="input"
                  required
                  value={editingEvent.endsAt}
                  onChange={(e) => setEditingEvent({ ...editingEvent, endsAt: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="edit-description">Edit Description</label>
              <textarea
                id="edit-description"
                className="textarea"
                rows={2}
                required
                minLength={10}
                value={editingEvent.description}
                onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })}
              />
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={busyEventId === editingEvent.id}
              >
                Save Event Changes
              </button>
            </div>
          </form>
        </section>
      )}

      {selectedEventBookings && (
        <section className="card mb-7">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="m-0 text-lg font-bold">
              Bookings for {selectedEventBookings.eventTitle}
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSelectedEventBookings(null)}
            >
              Close
            </button>
          </div>
          {selectedEventBookings.bookings.length === 0 ? (
            <p className="m-0 text-slate-600">No bookings for this event yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left">
                    <th scope="col" className="p-2">Code</th>
                    <th scope="col" className="p-2">Attendee</th>
                    <th scope="col" className="p-2">Qty</th>
                    <th scope="col" className="p-2">Snapshot Total</th>
                    <th scope="col" className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedEventBookings.bookings.map((bk) => (
                    <tr key={bk.id} className="border-b border-slate-200">
                      <td className="p-2 font-mono">{bk.bookingCode}</td>
                      <td className="p-2">{bk.user ? `${bk.user.name} (${bk.user.email})` : bk.userId}</td>
                      <td className="p-2">{bk.quantity}</td>
                      <td className="p-2 tabular-nums">
                        {formatMoney(bk.totalPriceCents, bk.currency)}
                      </td>
                      <td className="p-2">
                        <StatusBadge status={bk.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                meta={selectedEventBookings.meta}
                onPageChange={(nextPage) =>
                  void loadEventBookings(
                    selectedEventBookings.eventId,
                    selectedEventBookings.eventTitle,
                    nextPage,
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="m-0 text-lg font-bold">Managed Events</h2>
        {loading ? (
          <div className="card">Loading events...</div>
        ) : events.length === 0 ? (
          <div className="card text-slate-600">
            No events created yet. Use the form above to add your first event.
          </div>
        ) : (
          <>
            {events.map((event) => {
              const isBusy = busyEventId === event.id;
              return (
                <article key={event.id} className="card">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <StatusBadge status={event.status} />
                        <span className="badge badge-neutral">{event.category}</span>
                        <span className="badge badge-neutral font-mono tracking-tight">
                          {event.eventCode}
                        </span>
                      </div>
                      <h3 className="mb-1 mt-0 text-base font-bold">{event.title}</h3>
                      <p className="m-0 text-sm text-slate-600">
                        {event.venue}, {event.city} · {formatDateTime(event.startsAt)}
                      </p>
                      <p className="tabular-nums mb-0 mt-1.5 text-sm">
                        Capacity: <strong>{event.bookedSeats}</strong> booked /{' '}
                        <strong>{event.totalSeats}</strong> total ({event.availableSeats} available)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {event.status !== 'CANCELLED' && (
                        <>
                          <div className="flex items-center gap-1.5">
                            <input
                              aria-label={`Price ${event.currency} for ${event.title}`}
                              type="number"
                              step="0.01"
                              min="0"
                              className="input tabular-nums w-24"
                              value={priceInputs[event.id] ?? ''}
                              onChange={(e) =>
                                setPriceInputs((prev) => ({ ...prev, [event.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void handleUpdatePrice(event.id)}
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
                              className="input tabular-nums w-24"
                              value={seatInputs[event.id] ?? ''}
                              onChange={(e) =>
                                setSeatInputs((prev) => ({ ...prev, [event.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void handleAddSeats(event.id)}
                            >
                              Add Seats
                            </button>
                          </div>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={() => openEditForm(event)}
                          >
                            Edit Details
                          </button>
                        </>
                      )}

                      {event.status === 'DRAFT' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(event.id, 'PUBLISHED')}
                        >
                          Publish
                        </button>
                      )}

                      {event.status !== 'CANCELLED' &&
                        (confirmCancelId === event.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={isBusy}
                              onClick={() => void handleStatusChange(event.id, 'CANCELLED')}
                            >
                              Confirm Cancel Event
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => setConfirmCancelId(null)}
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isBusy}
                            onClick={() => setConfirmCancelId(event.id)}
                          >
                            Cancel Event
                          </button>
                        ))}

                      {confirmDeleteId === event.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isBusy}
                            onClick={() => void handleDeleteEvent(event)}
                          >
                            Confirm Delete Event
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(event.id)}
                        >
                          Delete Event
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isBusy}
                        onClick={() => void handleInspectBookings(event)}
                      >
                        Bookings
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </section>
    </main>
  );
}
