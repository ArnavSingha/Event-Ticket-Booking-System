import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminEventsPage } from './AdminEventsPage';

const mockListEvents = vi.fn();
const mockAddSeats = vi.fn();
const mockUpdateEvent = vi.fn();
const mockCreateEvent = vi.fn();
const mockDeleteEvent = vi.fn();
const mockGetEventBookings = vi.fn();

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
  apiClient: {
    listEvents: (...args: unknown[]) => mockListEvents(...args),
    addSeats: (...args: unknown[]) => mockAddSeats(...args),
    updateEvent: (...args: unknown[]) => mockUpdateEvent(...args),
    createEvent: (...args: unknown[]) => mockCreateEvent(...args),
    deleteEvent: (...args: unknown[]) => mockDeleteEvent(...args),
    getEventBookings: (...args: unknown[]) => mockGetEventBookings(...args),
  },
}));

describe('AdminEventsPage', () => {
  beforeEach(() => {
    mockListEvents.mockReset();
    mockAddSeats.mockReset();
    mockUpdateEvent.mockReset();
    mockCreateEvent.mockReset();
    mockDeleteEvent.mockReset();
    mockGetEventBookings.mockReset();
  });

  it('validates seat addition input, adds seats, and requires confirmation before cancelling an event', async () => {
    const sampleEvent = {
      id: 'evt-1',
      eventCode: 'CONF-2027',
      title: 'Admin Managed Conf',
      description: 'Annual architecture event',
      venue: 'Main Hall',
      city: 'Bengaluru',
      category: 'CONFERENCE',
      startsAt: '2027-08-01T10:00:00.000Z',
      endsAt: '2027-08-01T18:00:00.000Z',
      priceCents: 4900,
      currency: 'USD',
      totalSeats: 100,
      bookedSeats: 10,
      availableSeats: 90,
      status: 'PUBLISHED',
    };

    mockListEvents.mockResolvedValue({
      items: [sampleEvent],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    mockAddSeats.mockResolvedValue({ ...sampleEvent, totalSeats: 125, availableSeats: 115 });
    mockUpdateEvent.mockResolvedValue({ ...sampleEvent, status: 'CANCELLED', bookedSeats: 0 });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Admin Managed Conf')).toBeInTheDocument();

    // Clicking Add Seats without input must show validation error instead of silently adding 10
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(mockAddSeats).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid positive integer/i);

    await user.type(screen.getByLabelText(/add seats for admin managed conf/i), '25');
    await user.click(screen.getByRole('button', { name: /add seats/i }));

    await waitFor(() => {
      expect(mockAddSeats).toHaveBeenCalledWith('evt-1', 25);
    });

    // Clicking Cancel Event requires explicit confirmation before firing PATCH
    await user.click(screen.getByRole('button', { name: /^cancel event$/i }));
    expect(mockUpdateEvent).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /confirm cancel event/i }));
    await waitFor(() => {
      expect(mockUpdateEvent).toHaveBeenCalledWith('evt-1', { status: 'CANCELLED' });
    });
  });

  it('supports editing event details inline', async () => {
    const sampleEvent = {
      id: 'evt-2',
      eventCode: 'WORK-2027',
      title: 'Original Title',
      description: 'Original description text',
      venue: 'Old Hall',
      city: 'Pune',
      category: 'WORKSHOP',
      startsAt: '2027-08-01T10:00:00.000Z',
      endsAt: '2027-08-01T14:00:00.000Z',
      priceCents: 3000,
      currency: 'USD',
      totalSeats: 40,
      bookedSeats: 0,
      availableSeats: 40,
      status: 'PUBLISHED',
    };

    mockListEvents.mockResolvedValue({
      items: [sampleEvent],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    mockUpdateEvent.mockResolvedValue({ ...sampleEvent, title: 'Updated Title' });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Original Title')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /edit details/i }));

    const titleInput = screen.getByLabelText(/edit title/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Updated Title');
    await user.selectOptions(screen.getByLabelText(/edit category/i), 'CONFERENCE');
    await user.selectOptions(screen.getByLabelText(/edit currency/i), 'EUR');
    await user.click(screen.getByRole('button', { name: /save event changes/i }));

    await waitFor(() => {
      expect(mockUpdateEvent).toHaveBeenCalledWith(
        'evt-2',
        expect.objectContaining({
          title: 'Updated Title',
          category: 'CONFERENCE',
          currency: 'EUR',
        }),
      );
    });
  });

  it('rejects price inputs with more than 2 decimals and paginates inspected event bookings', async () => {
    const sampleEvent = {
      id: 'evt-3',
      eventCode: 'PAGE-2027',
      title: 'Paged Bookings Event',
      description: 'Event with multiple pages of bookings',
      venue: 'Hall A',
      city: 'Delhi',
      category: 'CONCERT',
      startsAt: '2027-08-01T10:00:00.000Z',
      endsAt: '2027-08-01T14:00:00.000Z',
      priceCents: 2500,
      currency: 'USD',
      totalSeats: 100,
      bookedSeats: 25,
      availableSeats: 75,
      status: 'PUBLISHED',
    };

    mockListEvents.mockResolvedValue({
      items: [sampleEvent],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    mockGetEventBookings
      .mockResolvedValueOnce({
        items: [
          {
            id: 'b-1',
            bookingCode: 'EVT-PAGE1',
            userId: 'u1',
            quantity: 1,
            totalPriceCents: 2500,
            currency: 'USD',
            status: 'CONFIRMED',
            user: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
          },
        ],
        meta: { page: 1, limit: 20, total: 21, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'b-2',
            bookingCode: 'EVT-PAGE2',
            userId: 'u2',
            quantity: 2,
            totalPriceCents: 5000,
            currency: 'USD',
            status: 'CONFIRMED',
            user: { id: 'u2', name: 'Bob', email: 'bob@example.com' },
          },
        ],
        meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
      });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Paged Bookings Event')).toBeInTheDocument();

    // Entering > 2 decimals must fail explicitly instead of silently rounding 12.345 -> 12.35
    const priceInput = screen.getByLabelText(/price usd for paged bookings event/i);
    await user.clear(priceInput);
    await user.type(priceInput, '12.345');
    await user.click(screen.getByRole('button', { name: /save price/i }));

    expect(mockUpdateEvent).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/2 decimal places/i);

    // Inspect bookings -> page 1 then paginate to page 2
    await user.click(screen.getByRole('button', { name: /^bookings$/i }));
    expect(await screen.findByText('EVT-PAGE1')).toBeInTheDocument();
    expect(mockGetEventBookings).toHaveBeenCalledWith('evt-3', 1);

    await user.click(screen.getByRole('button', { name: /^next$/i }));
    expect(await screen.findByText('EVT-PAGE2')).toBeInTheDocument();
    expect(mockGetEventBookings).toHaveBeenLastCalledWith('evt-3', 2);
  });

  it('creates events with normalized eventCode and supports two-step event deletion', async () => {
    const sampleEvent = {
      id: 'evt-del-1',
      eventCode: 'DEL-01',
      title: 'Deletable Workshop',
      description: 'Safe to delete event',
      venue: 'Room 1',
      city: 'Pune',
      category: 'WORKSHOP',
      startsAt: '2027-08-01T10:00:00.000Z',
      endsAt: '2027-08-01T14:00:00.000Z',
      priceCents: 1500,
      currency: 'USD',
      totalSeats: 20,
      bookedSeats: 0,
      availableSeats: 20,
      status: 'DRAFT',
    };

    mockListEvents
      .mockResolvedValueOnce({
        items: [sampleEvent],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        items: [sampleEvent],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });

    mockCreateEvent.mockResolvedValueOnce({ ...sampleEvent, id: 'evt-new', eventCode: 'NEW-27' });
    mockDeleteEvent.mockResolvedValueOnce({ deleted: true, id: 'evt-del-1' });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('DEL-01')).toBeInTheDocument();

    // Fill Create Event form including eventCode
    await user.type(screen.getByLabelText(/event code/i), '  new-27 ');
    await user.type(screen.getByLabelText(/^title$/i), 'Created Summit');
    await user.type(screen.getByLabelText(/^venue$/i), 'Expo Hall');
    await user.type(screen.getByLabelText(/^city$/i), 'Bengaluru');
    await user.type(screen.getByLabelText(/^description$/i), 'Created with explicit event code.');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    await waitFor(() => {
      expect(mockCreateEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventCode: 'NEW-27',
          title: 'Created Summit',
        }),
      );
    });

    // Two-step delete confirmation
    await user.click(screen.getByRole('button', { name: /^delete event$/i }));
    expect(mockDeleteEvent).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /confirm delete event/i }));
    await waitFor(() => {
      expect(mockDeleteEvent).toHaveBeenCalledWith('evt-del-1');
    });
  });

  it('closes open Edit Details panel when that event is cancelled, validates date order, and steps back from empty page 2 on delete', async () => {
    const page2Event = {
      id: 'evt-p2',
      eventCode: 'PAGE2-01',
      title: 'Page 2 Event',
      description: 'Event on page 2 for pagination and cancel checks.',
      venue: 'Hall 2',
      city: 'Pune',
      category: 'CONCERT',
      startsAt: '2027-08-01T10:00:00.000Z',
      endsAt: '2027-08-01T14:00:00.000Z',
      priceCents: 2000,
      currency: 'USD',
      totalSeats: 30,
      bookedSeats: 0,
      availableSeats: 30,
      status: 'PUBLISHED',
    };

    mockListEvents
      .mockResolvedValueOnce({
        items: [{ ...page2Event, id: 'evt-p1', title: 'Page 1 Event' }],
        meta: { page: 1, limit: 20, total: 21, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [page2Event],
        meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [page2Event],
        meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { page: 2, limit: 20, total: 20, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        items: [{ ...page2Event, id: 'evt-p1', title: 'Page 1 Event' }],
        meta: { page: 1, limit: 20, total: 20, totalPages: 1 },
      });

    mockUpdateEvent.mockResolvedValueOnce({ ...page2Event, status: 'CANCELLED' });
    mockDeleteEvent.mockResolvedValueOnce({ deleted: true, id: 'evt-p2' });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Page 1 Event')).toBeInTheDocument();

    // Validation: endsAt <= startsAt should fail client-side without calling createEvent
    const startsInput = screen.getByLabelText(/^starts at$/i);
    const endsInput = screen.getByLabelText(/^ends at$/i);
    await user.clear(startsInput);
    await user.type(startsInput, '2027-09-10T15:00');
    await user.clear(endsInput);
    await user.type(endsInput, '2027-09-10T14:00');
    await user.type(screen.getByLabelText(/event code/i), 'BAD-TIME-1');
    await user.type(screen.getByLabelText(/^title$/i), 'Invalid Time Event');
    await user.type(screen.getByLabelText(/^venue$/i), 'Hall X');
    await user.type(screen.getByLabelText(/^city$/i), 'Pune');
    await user.type(screen.getByLabelText(/^description$/i), 'End time is before start time.');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(mockCreateEvent).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/end time must be after start time/i);

    // Move to page 2, open Edit Details, then Cancel Event -> Edit panel must close
    await user.click(screen.getByRole('button', { name: /^next$/i }));
    expect(await screen.findByText('Page 2 Event')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /edit details/i }));
    expect(screen.getByText('Edit Event Details')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^cancel event$/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancel event/i }));

    await waitFor(() => {
      expect(screen.queryByText('Edit Event Details')).not.toBeInTheDocument();
    });

    // Delete last item on page 2 -> automatically steps back to page 1
    await user.click(screen.getByRole('button', { name: /^delete event$/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete event/i }));

    expect(await screen.findByText('Page 1 Event')).toBeInTheDocument();
    expect(mockListEvents).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
  });

  it('displays admin KPI stats strip and allows collapsing and expanding the Create New Event panel', async () => {
    mockListEvents.mockResolvedValue({
      items: [
        {
          id: 'evt-kpi-1',
          eventCode: 'KPI-01',
          title: 'KPI Event One',
          description: 'Published event for KPI test',
          venue: 'Main Hall',
          city: 'Mumbai',
          category: 'CONFERENCE',
          startsAt: '2027-09-01T10:00:00.000Z',
          endsAt: '2027-09-01T14:00:00.000Z',
          priceCents: 3000,
          currency: 'USD',
          totalSeats: 100,
          bookedSeats: 40,
          availableSeats: 60,
          status: 'PUBLISHED',
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('KPI Event One')).toBeInTheDocument();
    const kpiRegion = screen.getByRole('region', { name: /admin overview/i });
    expect(kpiRegion).toHaveTextContent('40 / 100');

    const toggleBtn = screen.getByRole('button', { name: /hide create form/i });
    await user.click(toggleBtn);
    expect(screen.queryByRole('heading', { name: /create new event/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /new event/i }));
    expect(screen.getByRole('heading', { name: /create new event/i })).toBeInTheDocument();
  });
});
