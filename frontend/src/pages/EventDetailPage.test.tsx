import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventDetailPage } from './EventDetailPage';

const mockGetEvent = vi.fn();
const mockCreateBooking = vi.fn();

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
  apiClient: {
    getEvent: (...args: unknown[]) => mockGetEvent(...args),
    createBooking: (...args: unknown[]) => mockCreateBooking(...args),
  },
}));

let currentMockUser: { id: string; name: string; email: string; role: 'USER' | 'ADMIN' } | null = {
  id: 'u1',
  name: 'Maya',
  email: 'maya@example.com',
  role: 'USER',
};

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({
    user: currentMockUser,
    token: currentMockUser ? 'jwt-token' : null,
    isLoading: false,
  }),
}));

describe('EventDetailPage', () => {
  beforeEach(() => {
    currentMockUser = {
      id: 'u1',
      name: 'Maya',
      email: 'maya@example.com',
      role: 'USER',
    };
    mockGetEvent.mockReset();
    mockCreateBooking.mockReset();
    sessionStorage.clear();
  });

  it('calculates total price live, sends idempotencyKey, clears sessionStorage on success, and clamps seats', async () => {
    mockGetEvent
      .mockResolvedValueOnce({
        id: 'evt-1',
        title: 'Midnight Synth Live',
        description: 'Electronic concert',
        venue: 'Echo Box',
        city: 'Mumbai',
        category: 'CONCERT',
        startsAt: '2027-07-01T19:00:00.000Z',
        endsAt: '2027-07-01T22:00:00.000Z',
        priceCents: 2500,
        currency: 'USD',
        totalSeats: 80,
        bookedSeats: 76,
        availableSeats: 4,
        status: 'PUBLISHED',
      })
      .mockResolvedValueOnce({
        id: 'evt-1',
        title: 'Midnight Synth Live',
        description: 'Electronic concert',
        venue: 'Echo Box',
        city: 'Mumbai',
        category: 'CONCERT',
        startsAt: '2027-07-01T19:00:00.000Z',
        endsAt: '2027-07-01T22:00:00.000Z',
        priceCents: 2500,
        currency: 'USD',
        totalSeats: 80,
        bookedSeats: 79,
        availableSeats: 1,
        status: 'PUBLISHED',
      });

    mockCreateBooking.mockResolvedValue({
      id: 'bk-1',
      bookingCode: 'EVT-ABCD1234567890EF',
      quantity: 3,
      unitPriceCents: 2500,
      totalPriceCents: 7500,
      currency: 'USD',
      status: 'CONFIRMED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-1']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Midnight Synth Live')).toBeInTheDocument();
    const select = screen.getByLabelText(/ticket quantity/i);
    await user.selectOptions(select, '3');

    expect(screen.getByText('$75.00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /book 3 tickets/i }));

    expect(mockCreateBooking).toHaveBeenCalledWith({
      eventId: 'evt-1',
      quantity: 3,
      idempotencyKey: expect.any(String),
    });
    expect(await screen.findByText('EVT-ABCD1234567890EF')).toBeInTheDocument();
    expect(screen.getByText(/Booked Total:/i)).toBeInTheDocument();
    expect(sessionStorage.getItem('stagepass_pending_booking:u1:evt-1')).toBeNull();
    expect(screen.getByText('1 of 80 seats left')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /book 1 ticket$/i })).toBeInTheDocument();
  });

  it('keeps confirmed booking visible when post-booking seat refresh fails', async () => {
    mockGetEvent
      .mockResolvedValueOnce({
        id: 'evt-2',
        title: 'Refresh Resilient Show',
        description: 'Testing separate refresh handling',
        venue: 'Echo Box',
        city: 'Mumbai',
        category: 'CONCERT',
        startsAt: '2027-07-01T19:00:00.000Z',
        endsAt: '2027-07-01T22:00:00.000Z',
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 0,
        availableSeats: 10,
        status: 'PUBLISHED',
      })
      .mockRejectedValueOnce(new Error('Transient network drop'));

    mockCreateBooking.mockResolvedValue({
      id: 'bk-2',
      bookingCode: 'EVT-9999AAAA1111BBBB',
      quantity: 2,
      unitPriceCents: 2000,
      totalPriceCents: 4000,
      currency: 'USD',
      status: 'CONFIRMED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-2']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Refresh Resilient Show')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/ticket quantity/i), '2');
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));

    expect(await screen.findByText('EVT-9999AAAA1111BBBB')).toBeInTheDocument();
    expect(screen.getByText(/could not be refreshed/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('8 of 10 seats left')).toBeInTheDocument();
  });

  it('persists pending idempotency key in sessionStorage on uncertain failure and reuses it after reload', async () => {
    const sampleEvent = {
      id: 'evt-3',
      title: 'Retry Safe Show',
      description: 'Testing sessionStorage idempotency persistence',
      venue: 'Echo Box',
      city: 'Pune',
      category: 'WORKSHOP',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 1500,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    };

    mockGetEvent.mockResolvedValue(sampleEvent);
    mockCreateBooking
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({
        id: 'bk-3',
        bookingCode: 'EVT-RETRY1234567890',
        quantity: 2,
        unitPriceCents: 1500,
        totalPriceCents: 3000,
        currency: 'USD',
        status: 'CONFIRMED',
      });

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter initialEntries={['/events/evt-3']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Retry Safe Show')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/ticket quantity/i), '2');
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/safely retry/i);
    // Quantity must stay frozen while the uncertain booking outcome is pending
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();

    const saved = JSON.parse(
      sessionStorage.getItem('stagepass_pending_booking:u1:evt-3') ?? 'null',
    ) as { key: string; quantity: number } | null;
    expect(saved).not.toBeNull();
    expect(saved?.quantity).toBe(2);

    // Simulate page reload by unmounting and remounting
    unmount();

    render(
      <MemoryRouter initialEntries={['/events/evt-3']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/reuse your saved idempotency key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));

    expect(mockCreateBooking).toHaveBeenLastCalledWith({
      eventId: 'evt-3',
      quantity: 2,
      idempotencyKey: saved?.key,
    });
    expect(await screen.findByText('EVT-RETRY1234567890')).toBeInTheDocument();
    expect(sessionStorage.getItem('stagepass_pending_booking:u1:evt-3')).toBeNull();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeEnabled();
  });

  it('aborts submission with explicit error if sessionStorage persistence fails', async () => {
    mockGetEvent.mockResolvedValue({
      id: 'evt-4',
      title: 'Storage Failure Event',
      description: 'Should refuse sending unrecoverable booking when storage fails',
      venue: 'Echo Box',
      city: 'Delhi',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 1500,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    });

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    try {
      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={['/events/evt-4']}>
          <Routes>
            <Route path="/events/:id" element={<EventDetailPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText('Storage Failure Event')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /book 1 ticket/i }));

      expect(mockCreateBooking).not.toHaveBeenCalled();
      expect(await screen.findByRole('alert')).toHaveTextContent(/session storage/i);
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('clears prior booking confirmation when navigating directly from one event to another', async () => {
    const evt1 = {
      id: 'evt-nav-1',
      title: 'Event One',
      description: 'First event',
      venue: 'Hall 1',
      city: 'Pune',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 1000,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    };
    const evt2 = {
      ...evt1,
      id: 'evt-nav-2',
      title: 'Event Two',
    };

    mockGetEvent.mockImplementation(async (id: string) => (id === 'evt-nav-1' ? evt1 : evt2));
    mockCreateBooking.mockResolvedValue({
      id: 'bk-nav-1',
      bookingCode: 'EVT-FIRSTONLY999',
      quantity: 1,
      unitPriceCents: 1000,
      totalPriceCents: 1000,
      currency: 'USD',
      status: 'CONFIRMED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-nav-1']}>
        <Routes>
          <Route
            path="/events/:id"
            element={
              <>
                <Link to="/events/evt-nav-2">Go To Event Two</Link>
                <EventDetailPage />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Event One')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }));
    expect(await screen.findByText('EVT-FIRSTONLY999')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /go to event two/i }));
    expect(await screen.findByText('Event Two')).toBeInTheDocument();
    expect(screen.queryByText('EVT-FIRSTONLY999')).not.toBeInTheDocument();
  });

  it('scopes pending recovery to authenticated userId across logout and account switching and validates restored payload', async () => {
    const sampleEvent = {
      id: 'evt-shared',
      title: 'Shared Browser Show',
      description: 'Account switch isolation check',
      venue: 'Echo Box',
      city: 'Pune',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 1500,
      currency: 'USD',
      totalSeats: 20,
      bookedSeats: 0,
      availableSeats: 20,
      status: 'PUBLISHED',
    };
    mockGetEvent.mockResolvedValue(sampleEvent);
    mockCreateBooking.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    // Also plant invalid format/quantity pending entry for u2 to test validation
    sessionStorage.setItem(
      'stagepass_pending_booking:u2:evt-shared',
      JSON.stringify({ key: 'bad', quantity: 99 }),
    );

    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter initialEntries={['/events/evt-shared']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Shared Browser Show')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/ticket quantity/i), '4');
    await user.click(screen.getByRole('button', { name: /book 4 tickets/i }));
    expect(await screen.findByText(/idempotency key and quantity are locked/i)).toBeInTheDocument();

    const u1Pending = sessionStorage.getItem('stagepass_pending_booking:u1:evt-shared');
    expect(u1Pending).toBeTruthy();

    // Logout: must not restore or leak User A's pending state while unauthenticated
    currentMockUser = null;
    rerender(
      <MemoryRouter initialEntries={['/events/evt-shared']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText(/saved idempotency key/i)).not.toBeInTheDocument();

    // Login as User B (u2): must not reuse u1 key, and invalid stored key/qty for u2 must be discarded
    currentMockUser = { id: 'u2', name: 'Bob', email: 'bob@example.com', role: 'USER' };
    rerender(
      <MemoryRouter initialEntries={['/events/evt-shared']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByLabelText(/ticket quantity/i)).toBeEnabled();
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('1');
    expect(sessionStorage.getItem('stagepass_pending_booking:u2:evt-shared')).toBeNull();

    // Switch back to User A (u1): User A's locked pending attempt restores cleanly
    currentMockUser = { id: 'u1', name: 'Maya', email: 'maya@example.com', role: 'USER' };
    rerender(
      <MemoryRouter initialEntries={['/events/evt-shared']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/reuse your saved idempotency key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('4');
  });

  it('displays CANCELLED status clearly on idempotent replay instead of Booking Confirmed', async () => {
    mockGetEvent.mockResolvedValue({
      id: 'evt-replay-cancel',
      title: 'Cancelled Replay Show',
      description: 'Testing cancelled replay rendering',
      venue: 'Echo Box',
      city: 'Mumbai',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 2000,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    });

    mockCreateBooking.mockResolvedValueOnce({
      id: 'bk-cancelled',
      bookingCode: 'EVT-REPLAYCANCEL',
      quantity: 2,
      unitPriceCents: 2000,
      totalPriceCents: 4000,
      currency: 'USD',
      status: 'CANCELLED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-replay-cancel']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cancelled Replay Show')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }));

    expect(await screen.findByText('EVT-REPLAYCANCEL')).toBeInTheDocument();
    expect(screen.queryByText(/booking confirmed/i)).not.toBeInTheDocument();
    expect(screen.getByText(/booking cancelled/i)).toBeInTheDocument();
  });

  it('ignores stale in-flight booking response when User A logs out and User B opens the same event', async () => {
    const sampleEvent = {
      id: 'evt-cross-user',
      title: 'Cross User Show',
      description: 'Testing stale booking completion across user switch',
      venue: 'Echo Box',
      city: 'Bengaluru',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 2000,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    };
    mockGetEvent.mockResolvedValue(sampleEvent);

    // Pre-seed User B's own locked pending attempt on the same event
    sessionStorage.setItem(
      'stagepass_pending_booking:u2:evt-cross-user',
      JSON.stringify({ key: 'user-b-pending-key-1', quantity: 3 }),
    );

    let resolveUserABooking!: (val: unknown) => void;
    mockCreateBooking.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveUserABooking = res;
        }),
    );

    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter initialEntries={['/events/evt-cross-user']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cross User Show')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }));
    expect(sessionStorage.getItem('stagepass_pending_booking:u1:evt-cross-user')).toBeTruthy();

    // User A logs out
    currentMockUser = null;
    rerender(
      <MemoryRouter initialEntries={['/events/evt-cross-user']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // User B logs in and opens the same event
    currentMockUser = { id: 'u2', name: 'Bob', email: 'bob@example.com', role: 'USER' };
    rerender(
      <MemoryRouter initialEntries={['/events/evt-cross-user']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/reuse your saved idempotency key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('3');

    // Now User A's in-flight booking finishes on the server
    await act(async () => {
      resolveUserABooking({
        id: 'bk-user-a',
        bookingCode: 'EVT-USERAONLY',
        quantity: 1,
        unitPriceCents: 2000,
        totalPriceCents: 2000,
        currency: 'USD',
        status: 'CONFIRMED',
      });
    });

    await new Promise((r) => setTimeout(r, 20));

    // Stale operation must NOT discard User A's pending recovery key (scoped safely by userId)
    const preservedUserA = JSON.parse(
      sessionStorage.getItem('stagepass_pending_booking:u1:evt-cross-user') ?? 'null',
    ) as { key: string; quantity: number } | null;
    expect(preservedUserA).not.toBeNull();
    expect(preservedUserA?.quantity).toBe(1);

    // User B's state, pending key, locked quantity, notice, and event seats must remain untouched
    expect(screen.queryByText('EVT-USERAONLY')).not.toBeInTheDocument();
    expect(screen.queryByText(/booking confirmed/i)).not.toBeInTheDocument();
    expect(screen.getByText('10 of 10 seats left')).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('3');
    expect(sessionStorage.getItem('stagepass_pending_booking:u2:evt-cross-user')).toContain(
      'user-b-pending-key-1',
    );
  });

  it('ignores stale in-flight booking response after navigating directly to another event', async () => {
    const evt1 = {
      id: 'evt-fly-1',
      title: 'In Flight Event 1',
      description: 'First event',
      venue: 'Hall 1',
      city: 'Pune',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 1000,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    };
    const evt2 = { ...evt1, id: 'evt-fly-2', title: 'Clean Target Event 2', totalSeats: 25, availableSeats: 25 };

    mockGetEvent.mockImplementation(async (id: string) => (id === 'evt-fly-1' ? evt1 : evt2));

    let resolveEvt1Booking!: (val: unknown) => void;
    mockCreateBooking.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveEvt1Booking = res;
        }),
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-fly-1']}>
        <Routes>
          <Route
            path="/events/:id"
            element={
              <>
                <Link to="/events/evt-fly-2">Jump To Event 2</Link>
                <EventDetailPage />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('In Flight Event 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book 1 ticket/i }));
    await user.click(screen.getByRole('link', { name: /jump to event 2/i }));

    expect(await screen.findByText('Clean Target Event 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /book 1 ticket/i })).toBeEnabled();

    await act(async () => {
      resolveEvt1Booking({
        id: 'bk-fly-1',
        bookingCode: 'EVT-STALEFLY1',
        quantity: 1,
        unitPriceCents: 1000,
        totalPriceCents: 1000,
        currency: 'USD',
        status: 'CONFIRMED',
      });
    });

    await new Promise((r) => setTimeout(r, 20));

    const preservedFly1 = JSON.parse(
      sessionStorage.getItem('stagepass_pending_booking:u1:evt-fly-1') ?? 'null',
    ) as { key: string; quantity: number } | null;
    expect(preservedFly1).not.toBeNull();
    expect(preservedFly1?.quantity).toBe(1);
    expect(screen.queryByText('EVT-STALEFLY1')).not.toBeInTheDocument();
    expect(screen.getByText('25 of 25 seats left')).toBeInTheDocument();
  });

  it('preserves pending idempotency key on stale success after navigating away and reuses it on return without duplicate booking', async () => {
    const evtA = {
      id: 'evt-preserve-a',
      title: 'Event Alpha',
      description: 'First event',
      venue: 'Hall A',
      city: 'Pune',
      category: 'CONCERT',
      startsAt: '2027-07-01T19:00:00.000Z',
      endsAt: '2027-07-01T22:00:00.000Z',
      priceCents: 2000,
      currency: 'USD',
      totalSeats: 10,
      bookedSeats: 0,
      availableSeats: 10,
      status: 'PUBLISHED',
    };
    const evtB = {
      ...evtA,
      id: 'evt-preserve-b',
      title: 'Event Beta',
      totalSeats: 15,
      availableSeats: 15,
    };

    mockGetEvent.mockImplementation(async (id: string) =>
      id === 'evt-preserve-a' ? evtA : evtB,
    );

    const bookingsByKey = new Map<
      string,
      {
        id: string;
        bookingCode: string;
        quantity: number;
        unitPriceCents: number;
        totalPriceCents: number;
        currency: string;
        status: 'CONFIRMED';
      }
    >();
    let resolveFirstAttempt!: (val: unknown) => void;

    mockCreateBooking.mockImplementation(
      ({ quantity, idempotencyKey }: { quantity: number; idempotencyKey: string }) => {
        if (mockCreateBooking.mock.calls.length === 1) {
          return new Promise((res) => {
            resolveFirstAttempt = (val) => {
              bookingsByKey.set(idempotencyKey, val as never);
              res(val);
            };
          });
        }
        const existing = bookingsByKey.get(idempotencyKey);
        if (existing) {
          return Promise.resolve(existing);
        }
        const created = {
          id: `bk-${bookingsByKey.size + 1}`,
          bookingCode: `EVT-NEW-${bookingsByKey.size + 1}`,
          quantity,
          unitPriceCents: 2000,
          totalPriceCents: 2000 * quantity,
          currency: 'USD',
          status: 'CONFIRMED' as const,
        };
        bookingsByKey.set(idempotencyKey, created);
        return Promise.resolve(created);
      },
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-preserve-a']}>
        <Routes>
          <Route
            path="/events/:id"
            element={
              <>
                <Link to="/events/evt-preserve-b">Go Event B</Link>
                <Link to="/events/evt-preserve-a">Return Event A</Link>
                <EventDetailPage />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    // 1. Start booking Event A
    expect(await screen.findByText('Event Alpha')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/ticket quantity/i), '2');
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));

    const firstKey = (mockCreateBooking.mock.calls[0]?.[0] as { idempotencyKey: string })
      .idempotencyKey;

    // 2. Navigate to Event B while Event A booking is in flight
    await user.click(screen.getByRole('link', { name: /go event b/i }));
    expect(await screen.findByText('Event Beta')).toBeInTheDocument();

    // 3. Resolve Event A's booking successfully while on Event B
    await act(async () => {
      resolveFirstAttempt({
        id: 'bk-preserve-a',
        bookingCode: 'EVT-PRESERVEA1',
        quantity: 2,
        unitPriceCents: 2000,
        totalPriceCents: 4000,
        currency: 'USD',
        status: 'CONFIRMED',
      });
    });

    // Pending recovery record for Event A MUST survive stale success
    const storedAfterStale = JSON.parse(
      sessionStorage.getItem('stagepass_pending_booking:u1:evt-preserve-a') ?? 'null',
    ) as { key: string; quantity: number } | null;
    expect(storedAfterStale).toEqual({ key: firstKey, quantity: 2 });

    // 4. Return to Event A
    await user.click(screen.getByRole('link', { name: /return event a/i }));
    expect(await screen.findByText('Event Alpha')).toBeInTheDocument();
    expect(await screen.findByText(/reuse your saved idempotency key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket quantity/i)).toBeDisabled();
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('2');

    // 5 & 6. Retry sends same key and backend returns the single original booking without duplicates
    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));
    expect(mockCreateBooking).toHaveBeenCalledTimes(2);
    expect(mockCreateBooking).toHaveBeenLastCalledWith({
      eventId: 'evt-preserve-a',
      quantity: 2,
      idempotencyKey: firstKey,
    });
    expect(bookingsByKey.size).toBe(1);
    expect(await screen.findByText('EVT-PRESERVEA1')).toBeInTheDocument();
    expect(sessionStorage.getItem('stagepass_pending_booking:u1:evt-preserve-a')).toBeNull();
  });

  it('renders an explicitly disabled Book button when a signed-in user views a sold-out event', async () => {
    mockGetEvent.mockResolvedValue({
      id: 'evt-soldout',
      eventCode: 'SOLD-OUT-1',
      title: 'Sold Out Arena Show',
      description: 'Full capacity',
      venue: 'Arena',
      city: 'Delhi',
      category: 'CONCERT',
      startsAt: '2027-08-01T18:00:00.000Z',
      endsAt: '2027-08-01T21:00:00.000Z',
      priceCents: 4500,
      currency: 'USD',
      totalSeats: 100,
      bookedSeats: 100,
      availableSeats: 0,
      status: 'PUBLISHED',
    });

    render(
      <MemoryRouter initialEntries={['/events/evt-soldout']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/all tickets are sold out/i)).toBeInTheDocument();
    const disabledBookBtn = screen.getByRole('button', { name: /sold out.*booking unavailable|booking unavailable/i });
    expect(disabledBookBtn).toBeDisabled();
  });

  it('synchronizes +/- quantity stepper with select and renders confirmation barcode pass', async () => {
    mockGetEvent.mockResolvedValue({
      id: 'evt-stepper',
      eventCode: 'STEP-2027',
      title: 'Acoustic Night',
      description: 'Intimate live session',
      venue: 'Studio B',
      city: 'Mumbai',
      category: 'CONCERT',
      startsAt: '2027-09-10T18:00:00.000Z',
      endsAt: '2027-09-10T21:00:00.000Z',
      priceCents: 2000,
      currency: 'USD',
      totalSeats: 40,
      bookedSeats: 10,
      availableSeats: 30,
      status: 'PUBLISHED',
    });

    mockCreateBooking.mockResolvedValue({
      id: 'bk-step',
      bookingCode: 'EVT-STEP9988',
      quantity: 2,
      unitPriceCents: 2000,
      totalPriceCents: 4000,
      currency: 'USD',
      status: 'CONFIRMED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/events/evt-stepper']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Acoustic Night')).toBeInTheDocument();

    const incBtn = screen.getByRole('button', { name: /increase seats/i });
    await user.click(incBtn);
    expect(screen.getByLabelText(/ticket quantity/i)).toHaveValue('2');
    expect(screen.getByRole('button', { name: /book 2 tickets/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /book 2 tickets/i }));
    expect(await screen.findByLabelText(/ticket barcode for evt-step9988/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy booking reference/i })).toBeInTheDocument();
  });
});
