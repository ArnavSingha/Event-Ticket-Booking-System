import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventsPage } from './EventsPage';

const mockListEvents = vi.fn();

vi.mock('../api/client', () => ({
  apiClient: {
    listEvents: (...args: unknown[]) => mockListEvents(...args),
  },
}));

describe('EventsPage', () => {
  beforeEach(() => {
    mockListEvents.mockReset();
  });

  it('renders fetched events with price and availability', async () => {
    mockListEvents.mockResolvedValue({
      items: [
        {
          id: 'evt-1',
          eventCode: 'ARCH-2027',
          title: 'Systems Architecture Summit',
          description: 'Deep technical conference',
          venue: 'Grand Civic Hall',
          city: 'Bengaluru',
          category: 'CONFERENCE',
          startsAt: '2027-06-15T10:00:00.000Z',
          endsAt: '2027-06-15T18:00:00.000Z',
          priceCents: 4900,
          currency: 'USD',
          totalSeats: 120,
          bookedSeats: 20,
          availableSeats: 100,
          status: 'PUBLISHED',
        },
      ],
      meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Systems Architecture Summit')).toBeInTheDocument();
    expect(screen.getByText('ARCH-2027')).toBeInTheDocument();
    expect(screen.getByText('$49.00')).toBeInTheDocument();
    expect(screen.getByText('100 of 120 seats left')).toBeInTheDocument();
  });

  it('submits search query and shows empty state when no results match', async () => {
    mockListEvents
      .mockResolvedValueOnce({
        items: [],
        meta: { page: 1, limit: 9, total: 0, totalPages: 0 },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { page: 1, limit: 9, total: 0, totalPages: 0 },
      });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/no events match your filters/i)).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/search by title/i);
    await user.type(searchInput, 'jazz');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    await waitFor(() => {
      expect(mockListEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'jazz', page: 1 }),
      );
    });
  });

  it('ignores stale out-of-order search responses when newer filters resolve first', async () => {
    let resolveSlow!: (val: unknown) => void;
    const slowPromise = new Promise((r) => {
      resolveSlow = r;
    });

    mockListEvents
      .mockReturnValueOnce(slowPromise)
      .mockResolvedValueOnce({
        items: [
          {
            id: 'evt-new',
            title: 'Fresh Search Match',
            description: 'Latest match',
            venue: 'Hall',
            city: 'Mumbai',
            category: 'CONCERT',
            startsAt: '2027-06-15T10:00:00.000Z',
            endsAt: '2027-06-15T12:00:00.000Z',
            priceCents: 2000,
            currency: 'USD',
            totalSeats: 20,
            bookedSeats: 0,
            availableSeats: 20,
            status: 'PUBLISHED',
          },
        ],
        meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
      });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    const searchInput = screen.getByPlaceholderText(/search by title/i);
    await user.type(searchInput, 'Fresh');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(await screen.findByText('Fresh Search Match')).toBeInTheDocument();

    // Now resolve the earlier slow initial request -> must NOT overwrite Fresh Search Match
    resolveSlow({
      items: [
        {
          id: 'evt-stale',
          title: 'Stale Old Event',
          description: 'Should be ignored',
          venue: 'Old Hall',
          city: 'Pune',
          category: 'OTHER',
          startsAt: '2027-06-15T10:00:00.000Z',
          endsAt: '2027-06-15T12:00:00.000Z',
          priceCents: 1000,
          currency: 'USD',
          totalSeats: 10,
          bookedSeats: 0,
          availableSeats: 10,
          status: 'PUBLISHED',
        },
      ],
      meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
    });

    await waitFor(() => {
      expect(screen.getByText('Fresh Search Match')).toBeInTheDocument();
      expect(screen.queryByText('Stale Old Event')).not.toBeInTheDocument();
    });
  });

  it('disables booking CTA on sold-out and already-started event cards', async () => {
    mockListEvents.mockResolvedValue({
      items: [
        {
          id: 'evt-soldout',
          eventCode: 'SOLD-01',
          title: 'Sold Out Concert',
          description: 'No seats remaining',
          venue: 'Main Hall',
          city: 'Mumbai',
          category: 'CONCERT',
          startsAt: '2027-08-15T18:00:00.000Z',
          endsAt: '2027-08-15T21:00:00.000Z',
          priceCents: 3000,
          currency: 'USD',
          totalSeats: 50,
          bookedSeats: 50,
          availableSeats: 0,
          status: 'PUBLISHED',
        },
        {
          id: 'evt-started',
          eventCode: 'PAST-01',
          title: 'Started Workshop',
          description: 'Already begun',
          venue: 'Lab 2',
          city: 'Pune',
          category: 'WORKSHOP',
          startsAt: '2020-01-01T10:00:00.000Z',
          endsAt: '2027-08-16T12:00:00.000Z',
          priceCents: 1500,
          currency: 'USD',
          totalSeats: 20,
          bookedSeats: 5,
          availableSeats: 15,
          status: 'PUBLISHED',
        },
      ],
      meta: { page: 1, limit: 9, total: 2, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Sold Out Concert')).toBeInTheDocument();
    const soldOutBtn = screen.getByRole('button', { name: /book.*sold out/i });
    expect(soldOutBtn).toBeDisabled();

    const startedBtn = screen.getByRole('button', { name: /book.*event started/i });
    expect(startedBtn).toBeDisabled();
  });

  it('submits date range, price range, and currency filters and validates decimal precision', async () => {
    mockListEvents.mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 9, total: 0, totalPages: 0 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/no events match your filters/i)).toBeInTheDocument();

    const minPriceInput = screen.getByLabelText(/min price/i);
    await user.type(minPriceInput, '12.345');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    expect(await screen.findByText(/at most 2 decimal places/i)).toBeInTheDocument();
    expect(mockListEvents).toHaveBeenCalledTimes(1);

    await user.clear(minPriceInput);
    await user.type(minPriceInput, '25.50');
    await user.type(screen.getByLabelText(/max price/i), '120');
    await user.selectOptions(screen.getByLabelText(/currency/i), 'USD');
    await user.type(screen.getByLabelText(/from date/i), '2027-06-01');
    await user.type(screen.getByLabelText(/to date/i), '2027-06-30');
    await user.click(screen.getByRole('button', { name: /apply/i }));

      await waitFor(() => {
      expect(mockListEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({
          fromDate: '2027-06-01',
          toDate: '2027-06-30',
          minPriceCents: 2550,
          maxPriceCents: 12000,
          currency: 'USD',
          page: 1,
        }),
      );
    });
  });

  it('allows filtering by currency alone and requires a specific currency when price bounds are entered', async () => {
    mockListEvents.mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 9, total: 0, totalPages: 0 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/no events match your filters/i)).toBeInTheDocument();

    // Entering minPrice while All Currencies is selected must show a clear inline error
    await user.type(screen.getByLabelText(/min price/i), '10');
    await user.click(screen.getByRole('button', { name: /apply/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/select a currency/i);
    expect(mockListEvents).toHaveBeenCalledTimes(1);

    // Clearing minPrice and selecting INR without price bounds still filters by currency
    await user.clear(screen.getByLabelText(/min price/i));
    await user.selectOptions(screen.getByLabelText(/currency/i), 'INR');
    await user.click(screen.getByRole('button', { name: /apply/i }));

      await waitFor(() => {
      expect(mockListEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({
          currency: 'INR',
          minPriceCents: undefined,
          maxPriceCents: undefined,
          page: 1,
        }),
      );
    });
  });

  it('filters immediately when a category quick-pill is clicked and supports removing active filter chips', async () => {
    mockListEvents.mockResolvedValue({
      items: [
        {
          id: 'evt-conf',
          eventCode: 'ARCH-2027',
          title: 'Systems Architecture Summit',
          description: 'Deep technical conference',
          venue: 'Grand Civic Hall',
          city: 'Bengaluru',
          category: 'CONFERENCE',
          startsAt: '2027-06-15T10:00:00.000Z',
          endsAt: '2027-06-15T18:00:00.000Z',
          priceCents: 4900,
          currency: 'USD',
          totalSeats: 120,
          bookedSeats: 30,
          availableSeats: 90,
          status: 'PUBLISHED',
        },
      ],
      meta: { page: 1, limit: 9, total: 1, totalPages: 1 },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Systems Architecture Summit')).toBeInTheDocument();

    const confPill = screen.getByRole('button', { name: /^conference$/i });
    await user.click(confPill);

    await waitFor(() => {
      expect(mockListEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({
          category: 'CONFERENCE',
          page: 1,
        }),
      );
    });

    const removeChipBtn = await screen.findByRole('button', { name: /remove category filter/i });
    await user.click(removeChipBtn);

    await waitFor(() => {
      expect(mockListEvents).toHaveBeenLastCalledWith(
        expect.objectContaining({
          category: undefined,
          page: 1,
        }),
      );
    });
  });
});
