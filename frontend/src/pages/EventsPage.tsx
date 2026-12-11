import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Search, Ticket } from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import type { EventCategory, EventItem, PaginationMeta } from '../types/api';
import { formatDateRange, formatMoney, parseExactPriceCents } from '../utils/format';

const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;

const CATEGORIES: Array<{ value: '' | EventCategory; label: string }> = [
  { value: '', label: 'All Categories' },
  { value: 'CONCERT', label: 'Concert' },
  { value: 'CONFERENCE', label: 'Conference' },
  { value: 'WORKSHOP', label: 'Workshop' },
  { value: 'SPORTS', label: 'Sports' },
  { value: 'THEATER', label: 'Theater' },
  { value: 'OTHER', label: 'Other' },
];

export function EventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 9, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);

  const [draftSearch, setDraftSearch] = useState('');
  const [draftCategory, setDraftCategory] = useState<'' | EventCategory>('');
  const [draftCity, setDraftCity] = useState('');
  const [draftFromDate, setDraftFromDate] = useState('');
  const [draftToDate, setDraftToDate] = useState('');
  const [draftMinPrice, setDraftMinPrice] = useState('');
  const [draftMaxPrice, setDraftMaxPrice] = useState('');
  const [draftCurrency, setDraftCurrency] = useState<string>('');
  const [draftInStockOnly, setDraftInStockOnly] = useState(false);
  const [draftSort, setDraftSort] = useState<'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc'>('startsAt:asc');

  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    category: '' as '' | EventCategory,
    city: '',
    fromDate: '',
    toDate: '',
    minPriceCents: undefined as number | undefined,
    maxPriceCents: undefined as number | undefined,
    currency: undefined as string | undefined,
    inStockOnly: false,
    sortBy: 'startsAt' as 'startsAt' | 'priceCents',
    sortOrder: 'asc' as 'asc' | 'desc',
    page: 1,
  });

  const requestIdRef = useRef(0);

  const loadEvents = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listEvents({
        search: appliedFilters.search || undefined,
        category: appliedFilters.category || undefined,
        city: appliedFilters.city || undefined,
        fromDate: appliedFilters.fromDate || undefined,
        toDate: appliedFilters.toDate || undefined,
        minPriceCents: appliedFilters.minPriceCents,
        maxPriceCents: appliedFilters.maxPriceCents,
        currency: appliedFilters.currency,
        inStockOnly: appliedFilters.inStockOnly || undefined,
        sortBy: appliedFilters.sortBy,
        sortOrder: appliedFilters.sortOrder,
        page: appliedFilters.page,
        limit: 9,
      });
      if (reqId !== requestIdRef.current) return;
      setEvents(res.items);
      setMeta(res.meta);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load events right now.');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [appliedFilters]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    setFilterError(null);

    let minPriceCents: number | undefined;
    let maxPriceCents: number | undefined;

    if (draftMinPrice.trim()) {
      const parsed = parseExactPriceCents(draftMinPrice);
      if (parsed === null) {
        setFilterError('Prices must be non-negative numbers with at most 2 decimal places.');
        return;
      }
      minPriceCents = parsed;
    }

    if (draftMaxPrice.trim()) {
      const parsed = parseExactPriceCents(draftMaxPrice);
      if (parsed === null) {
        setFilterError('Prices must be non-negative numbers with at most 2 decimal places.');
        return;
      }
      maxPriceCents = parsed;
    }

    if (minPriceCents !== undefined && maxPriceCents !== undefined && minPriceCents > maxPriceCents) {
      setFilterError('Minimum price cannot exceed maximum price.');
      return;
    }

    if (draftFromDate && draftToDate && draftFromDate > draftToDate) {
      setFilterError('From date cannot be later than To date.');
      return;
    }

    const hasPriceFilter = minPriceCents !== undefined || maxPriceCents !== undefined;
    if (hasPriceFilter && !draftCurrency) {
      setFilterError('Please select a currency when filtering by Min Price or Max Price.');
      return;
    }

    const [sortBy, sortOrder] = draftSort.split(':') as ['startsAt' | 'priceCents', 'asc' | 'desc'];
    setAppliedFilters({
      search: draftSearch.trim(),
      category: draftCategory,
      city: draftCity.trim(),
      fromDate: draftFromDate,
      toDate: draftToDate,
      minPriceCents,
      maxPriceCents,
      currency: draftCurrency || undefined,
      inStockOnly: draftInStockOnly,
      sortBy,
      sortOrder,
      page: 1,
    });
  };

  const handleReset = () => {
    setFilterError(null);
    setDraftSearch('');
    setDraftCategory('');
    setDraftCity('');
    setDraftFromDate('');
    setDraftToDate('');
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setDraftCurrency('');
    setDraftInStockOnly(false);
    setDraftSort('startsAt:asc');
    setAppliedFilters({
      search: '',
      category: '',
      city: '',
      fromDate: '',
      toDate: '',
      minPriceCents: undefined,
      maxPriceCents: undefined,
      currency: undefined,
      inStockOnly: false,
      sortBy: 'startsAt',
      sortOrder: 'asc',
      page: 1,
    });
  };

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Upcoming Events</h1>
          <p className="page-subtitle">
            Browse live concerts, conferences, workshops, and sports with real-time seat availability.
          </p>
        </div>
      </div>

      <form className="card mb-6 grid gap-3" onSubmit={handleApplyFilters}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="field">
            <label htmlFor="search-events">Search</label>
            <div className="relative">
              <input
                id="search-events"
                type="text"
                className="input"
                placeholder="Search by title, event code, venue, or city..."
                value={draftSearch}
                onChange={(e) => setDraftSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="filter-category">Category</label>
            <select
              id="filter-category"
              className="select"
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value as '' | EventCategory)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.label} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="filter-city">City</label>
            <input
              id="filter-city"
              type="text"
              className="input"
              placeholder="Any city"
              value={draftCity}
              onChange={(e) => setDraftCity(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="sort-events">Sort By</label>
            <select
              id="sort-events"
              className="select"
              value={draftSort}
              onChange={(e) =>
                setDraftSort(e.target.value as 'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc')
              }
            >
              <option value="startsAt:asc">Soonest First</option>
              <option value="priceCents:asc">Price: Low to High</option>
              <option value="priceCents:desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.9fr_0.9fr_0.8fr_auto]">
          <div className="field">
            <label htmlFor="filter-from-date">From Date</label>
            <input
              id="filter-from-date"
              type="date"
              className="input"
              value={draftFromDate}
              onChange={(e) => setDraftFromDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-to-date">To Date</label>
            <input
              id="filter-to-date"
              type="date"
              className="input"
              value={draftToDate}
              onChange={(e) => setDraftToDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-min-price">Min Price</label>
            <input
              id="filter-min-price"
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="0.00"
              value={draftMinPrice}
              onChange={(e) => setDraftMinPrice(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-max-price">Max Price</label>
            <input
              id="filter-max-price"
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="Any"
              value={draftMaxPrice}
              onChange={(e) => setDraftMaxPrice(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-currency">Currency</label>
            <select
              id="filter-currency"
              className="select"
              value={draftCurrency}
              onChange={(e) => setDraftCurrency(e.target.value)}
            >
              <option value="">All Currencies</option>
              {CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end">
            <label className="mr-1 inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={draftInStockOnly}
                onChange={(e) => setDraftInStockOnly(e.target.checked)}
              />
              Available only
            </label>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset}>
              Reset
            </button>
            <button type="submit" className="btn btn-primary">
              <Search size={15} aria-hidden="true" />
              Apply
            </button>
          </div>
        </div>

        {filterError && (
          <div className="alert alert-error" role="alert">
            {filterError}
          </div>
        )}
      </form>

      {error && (
        <div className="alert alert-error mb-5" role="alert">
          {error}{' '}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadEvents()}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid-events" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card min-h-[210px] opacity-60">
              <div className="mb-3 h-4 w-2/5 rounded bg-slate-200" />
              <div className="mb-3 h-6 w-4/5 rounded bg-slate-200" />
              <div className="h-3.5 w-3/5 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="card py-10 px-4 text-center">
          <p className="mb-4 mt-0 text-slate-600">
            No events match your filters.
          </p>
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid-events">
            {events.map((event) => {
              const soldOut = event.availableSeats <= 0;
              const isStarted = new Date(event.startsAt).getTime() <= Date.now();
              const unbookable = soldOut || isStarted;
              return (
                <article
                  key={event.id}
                  className="card flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge badge-neutral">{event.category}</span>
                        <span className="badge badge-neutral font-mono tracking-tight">
                          {event.eventCode}
                        </span>
                      </div>
                      <span
                        className={`badge tabular-nums ${soldOut ? 'badge-danger' : isStarted ? 'badge-warning' : 'badge-success'}`}
                      >
                        {soldOut
                          ? 'Sold Out'
                          : isStarted
                            ? 'Started'
                            : `${event.availableSeats} of ${event.totalSeats} seats left`}
                      </span>
                    </div>

                    <h2 className="mb-2 mt-0 text-lg font-bold leading-snug">
                      {event.title}
                    </h2>

                    <div className="flex flex-col gap-1 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={14} aria-hidden="true" />
                        {formatDateRange(event.startsAt, event.endsAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={14} aria-hidden="true" />
                        {event.venue}, {event.city}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3.5">
                    <span className="tabular-nums text-lg font-bold">
                      {formatMoney(event.priceCents, event.currency)}
                    </span>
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
            })}
          </div>

          <Pagination
            meta={meta}
            onPageChange={(page) => setAppliedFilters((prev) => ({ ...prev, page }))}
          />
        </>
      )}
    </main>
  );
}
