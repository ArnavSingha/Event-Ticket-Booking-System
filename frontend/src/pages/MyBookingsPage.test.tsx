import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MyBookingsPage } from './MyBookingsPage';

const mockGetMyBookings = vi.fn();
const mockCancelBooking = vi.fn();

vi.mock('../api/client', () => ({
  apiClient: {
    getMyBookings: (...args: unknown[]) => mockGetMyBookings(...args),
    cancelBooking: (...args: unknown[]) => mockCancelBooking(...args),
  },
}));

describe('MyBookingsPage', () => {
  beforeEach(() => {
    mockGetMyBookings.mockReset();
    mockCancelBooking.mockReset();
  });

  it('displays bookings with price snapshot and supports two-step cancellation', async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 3600 * 1000).toISOString();

    mockGetMyBookings
      .mockResolvedValueOnce({
        items: [
          {
            id: 'bk-1',
            bookingCode: 'EVT-SNAP1234',
            userId: 'u1',
            eventId: 'evt-1',
            quantity: 2,
            unitPriceCents: 3000,
            totalPriceCents: 6000,
            currency: 'USD',
            status: 'CONFIRMED',
            cancelledAt: null,
            createdAt: new Date().toISOString(),
            event: {
              id: 'evt-1',
              title: 'TDD Workshop',
              venue: 'Lab 4',
              city: 'Pune',
              startsAt: future,
              endsAt: futureEnd,
              status: 'PUBLISHED',
            },
          },
        ],
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'bk-1',
            bookingCode: 'EVT-SNAP1234',
            userId: 'u1',
            eventId: 'evt-1',
            quantity: 2,
            unitPriceCents: 3000,
            totalPriceCents: 6000,
            currency: 'USD',
            status: 'CANCELLED',
            cancelledAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            event: {
              id: 'evt-1',
              title: 'TDD Workshop',
              venue: 'Lab 4',
              city: 'Pune',
              startsAt: future,
              endsAt: futureEnd,
              status: 'PUBLISHED',
            },
          },
        ],
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      });

    mockCancelBooking.mockResolvedValue({
      id: 'bk-1',
      bookingCode: 'EVT-SNAP1234',
      status: 'CANCELLED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('EVT-SNAP1234')).toBeInTheDocument();
    expect(screen.getByText('$60.00')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancel/i }));

    await waitFor(() => {
      expect(mockCancelBooking).toHaveBeenCalledWith('bk-1');
    });
    expect(await screen.findByText(/EVT-SNAP1234 cancelled and seats restored/i)).toBeInTheDocument();
  });

  it('ignores stale out-of-order booking list responses on rapid filter change', async () => {
    let resolveSlow!: (val: unknown) => void;
    const slowInitial = new Promise((r) => {
      resolveSlow = r;
    });
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    mockGetMyBookings
      .mockReturnValueOnce(slowInitial)
      .mockResolvedValueOnce({
        items: [
          {
            id: 'bk-new',
            bookingCode: 'EVT-CANCELLED-MATCH',
            userId: 'u1',
            eventId: 'evt-1',
            quantity: 1,
            unitPriceCents: 1500,
            totalPriceCents: 1500,
            currency: 'USD',
            status: 'CANCELLED',
            cancelledAt: future,
            createdAt: future,
            event: {
              id: 'evt-1',
              title: 'Filtered Match Event',
              venue: 'Hall',
              city: 'Pune',
              startsAt: future,
              endsAt: future,
              status: 'PUBLISHED',
            },
          },
        ],
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>,
    );

    await user.selectOptions(screen.getByLabelText(/status/i), 'CANCELLED');
    expect(await screen.findByText('EVT-CANCELLED-MATCH')).toBeInTheDocument();

    resolveSlow({
      items: [
        {
          id: 'bk-stale',
          bookingCode: 'EVT-STALE-ALL',
          userId: 'u1',
          eventId: 'evt-2',
          quantity: 1,
          unitPriceCents: 1500,
          totalPriceCents: 1500,
          currency: 'USD',
          status: 'CONFIRMED',
          cancelledAt: null,
          createdAt: future,
          event: {
            id: 'evt-2',
            title: 'Stale Event',
            venue: 'Hall',
            city: 'Pune',
            startsAt: future,
            endsAt: future,
            status: 'PUBLISHED',
          },
        },
      ],
      meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    await waitFor(() => {
      expect(screen.getByText('EVT-CANCELLED-MATCH')).toBeInTheDocument();
      expect(screen.queryByText('EVT-STALE-ALL')).not.toBeInTheDocument();
    });
  });

  it('steps back to previous page when cancelling the last booking on page 2', async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 3600 * 1000).toISOString();

    const makeBooking = (id: string, code: string) => ({
      id,
      bookingCode: code,
      userId: 'u1',
      eventId: 'evt-1',
      quantity: 1,
      unitPriceCents: 2000,
      totalPriceCents: 2000,
      currency: 'USD',
      status: 'CONFIRMED',
      cancelledAt: null,
      createdAt: future,
      event: {
        id: 'evt-1',
        title: `Event ${code}`,
        venue: 'Hall',
        city: 'Pune',
        startsAt: future,
        endsAt: futureEnd,
        status: 'PUBLISHED',
      },
    });

    mockGetMyBookings
      .mockResolvedValueOnce({
        items: [makeBooking('bk-p1', 'EVT-PAGE1-ONLY')],
        meta: { page: 1, limit: 12, total: 13, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [makeBooking('bk-p2', 'EVT-PAGE2-LAST')],
        meta: { page: 2, limit: 12, total: 13, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { page: 2, limit: 12, total: 12, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        items: [makeBooking('bk-p1', 'EVT-PAGE1-ONLY')],
        meta: { page: 1, limit: 12, total: 12, totalPages: 1 },
      });

    mockCancelBooking.mockResolvedValueOnce({
      id: 'bk-p2',
      bookingCode: 'EVT-PAGE2-LAST',
      status: 'CANCELLED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('EVT-PAGE1-ONLY')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^next$/i }));
    expect(await screen.findByText('EVT-PAGE2-LAST')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    await user.click(screen.getByRole('button', { name: /confirm cancel/i }));

    expect(await screen.findByText('EVT-PAGE1-ONLY')).toBeInTheDocument();
    expect(mockGetMyBookings).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
  });

  it('renders perforated pass barcode, copy button, and segmented status tabs', async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mockGetMyBookings.mockResolvedValue({
      items: [
        {
          id: 'bk-pass',
          bookingCode: 'EVT-PASS777',
          userId: 'u1',
          eventId: 'evt-1',
          quantity: 1,
          unitPriceCents: 2500,
          totalPriceCents: 2500,
          currency: 'USD',
          status: 'CONFIRMED',
          cancelledAt: null,
          createdAt: future,
          event: {
            id: 'evt-1',
            eventCode: 'SYNTH-2027',
            title: 'Midnight Synth Live',
            venue: 'Echo Box',
            city: 'Mumbai',
            startsAt: future,
            endsAt: future,
            status: 'PUBLISHED',
          },
        },
      ],
      meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByLabelText(/ticket barcode for evt-pass777/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy booking code/i })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /confirmed/i }));
    await waitFor(() => {
      expect(mockGetMyBookings).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'CONFIRMED', page: 1 }),
      );
    });
  });
});
