import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient, ApiError } from '../api/client';
import { Pagination } from '../components/Pagination';
import {
  CatalogDiscoveryBar,
  type CatalogAppliedFilters,
} from '../components/events/CatalogDiscoveryBar';
import { EventCard } from '../components/events/EventCard';
import type { EventCategory, EventItem, PaginationMeta } from '../types/api';
import { parseExactPriceCents } from '../utils/format';

const DEFAULT_APPLIED_FILTERS: CatalogAppliedFilters = {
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
};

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
  const [draftSort, setDraftSort] = useState<'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc'>(
    'startsAt:asc',
  );

  const [appliedFilters, setAppliedFilters] = useState<CatalogAppliedFilters>(DEFAULT_APPLIED_FILTERS);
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

  const handleQuickCategory = (category: '' | EventCategory) => {
    setFilterError(null);
    setDraftCategory(category);
    setAppliedFilters((prev) => ({
      ...prev,
      category,
      page: 1,
    }));
  };

  const handleRemoveChip = (
    key: 'search' | 'category' | 'city' | 'dateRange' | 'priceRange' | 'currency' | 'inStockOnly',
  ) => {
    setFilterError(null);
    if (key === 'search') {
      setDraftSearch('');
      setAppliedFilters((prev) => ({ ...prev, search: '', page: 1 }));
    } else if (key === 'category') {
      setDraftCategory('');
      setAppliedFilters((prev) => ({ ...prev, category: '', page: 1 }));
    } else if (key === 'city') {
      setDraftCity('');
      setAppliedFilters((prev) => ({ ...prev, city: '', page: 1 }));
    } else if (key === 'dateRange') {
      setDraftFromDate('');
      setDraftToDate('');
      setAppliedFilters((prev) => ({ ...prev, fromDate: '', toDate: '', page: 1 }));
    } else if (key === 'priceRange') {
      setDraftMinPrice('');
      setDraftMaxPrice('');
      setAppliedFilters((prev) => ({
        ...prev,
        minPriceCents: undefined,
        maxPriceCents: undefined,
        page: 1,
      }));
    } else if (key === 'currency') {
      setDraftCurrency('');
      setAppliedFilters((prev) => ({ ...prev, currency: undefined, page: 1 }));
    } else if (key === 'inStockOnly') {
      setDraftInStockOnly(false);
      setAppliedFilters((prev) => ({ ...prev, inStockOnly: false, page: 1 }));
    }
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
    setAppliedFilters(DEFAULT_APPLIED_FILTERS);
  };

  return (
    <main className="page container">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">
            <span className="page-eyebrow-dot" aria-hidden="true" />
            Live Ticket Catalog
          </span>
          <h1 className="page-title">Upcoming Events</h1>
          <p className="page-subtitle">
            Browse live concerts, conferences, workshops, and sports with real-time seat availability.
          </p>
        </div>

        <span className="badge badge-neutral tabular-nums font-mono">
          {loading ? 'Syncing...' : `${meta.total} ${meta.total === 1 ? 'event' : 'events'} available`}
        </span>
      </div>

      <CatalogDiscoveryBar
        draftSearch={draftSearch}
        draftCategory={draftCategory}
        draftCity={draftCity}
        draftFromDate={draftFromDate}
        draftToDate={draftToDate}
        draftMinPrice={draftMinPrice}
        draftMaxPrice={draftMaxPrice}
        draftCurrency={draftCurrency}
        draftInStockOnly={draftInStockOnly}
        draftSort={draftSort}
        appliedFilters={appliedFilters}
        filterError={filterError}
        onDraftSearch={setDraftSearch}
        onDraftCategory={setDraftCategory}
        onDraftCity={setDraftCity}
        onDraftFromDate={setDraftFromDate}
        onDraftToDate={setDraftToDate}
        onDraftMinPrice={setDraftMinPrice}
        onDraftMaxPrice={setDraftMaxPrice}
        onDraftCurrency={setDraftCurrency}
        onDraftInStockOnly={setDraftInStockOnly}
        onDraftSort={setDraftSort}
        onQuickCategory={handleQuickCategory}
        onRemoveChip={handleRemoveChip}
        onSubmit={handleApplyFilters}
        onReset={handleReset}
      />

      {error && (
        <div className="alert alert-error mb-5 flex flex-wrap items-center justify-between gap-2" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadEvents()}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid-events" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="card min-h-[250px] space-y-4">
              <div className="flex justify-between">
                <div className="skeleton-shimmer h-5 w-28 rounded-full" />
                <div className="skeleton-shimmer h-5 w-24 rounded-full" />
              </div>
              <div className="flex gap-3">
                <div className="skeleton-shimmer h-12 w-12 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton-shimmer h-5 w-4/5 rounded" />
                  <div className="skeleton-shimmer h-4 w-3/5 rounded" />
                </div>
              </div>
              <div className="skeleton-shimmer h-2 w-full rounded-full" />
              <div className="flex items-center justify-between pt-2">
                <div className="skeleton-shimmer h-6 w-20 rounded" />
                <div className="skeleton-shimmer h-8 w-28 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="card py-12 px-4 text-center">
          <p className="mb-4 mt-0 text-ink-muted">No events match your filters.</p>
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid-events">
            {events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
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
