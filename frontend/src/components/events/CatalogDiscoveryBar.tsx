import type { FormEvent } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import type { EventCategory } from '../../types/api';
import { getCategoryMeta } from '../../utils/categoryMeta';

const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;

const EVENT_CATEGORIES: Array<{ value: '' | EventCategory; label: string }> = [
  { value: '', label: 'All Categories' },
  { value: 'CONCERT', label: 'Concert' },
  { value: 'CONFERENCE', label: 'Conference' },
  { value: 'WORKSHOP', label: 'Workshop' },
  { value: 'SPORTS', label: 'Sports' },
  { value: 'THEATER', label: 'Theater' },
  { value: 'OTHER', label: 'Other' },
];

export interface CatalogAppliedFilters {
  search: string;
  category: '' | EventCategory;
  city: string;
  fromDate: string;
  toDate: string;
  minPriceCents: number | undefined;
  maxPriceCents: number | undefined;
  currency: string | undefined;
  inStockOnly: boolean;
  sortBy: 'startsAt' | 'priceCents';
  sortOrder: 'asc' | 'desc';
  page: number;
}

interface CatalogDiscoveryBarProps {
  draftSearch: string;
  draftCategory: '' | EventCategory;
  draftCity: string;
  draftFromDate: string;
  draftToDate: string;
  draftMinPrice: string;
  draftMaxPrice: string;
  draftCurrency: string;
  draftInStockOnly: boolean;
  draftSort: 'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc';
  appliedFilters: CatalogAppliedFilters;
  filterError: string | null;
  onDraftSearch: (v: string) => void;
  onDraftCategory: (v: '' | EventCategory) => void;
  onDraftCity: (v: string) => void;
  onDraftFromDate: (v: string) => void;
  onDraftToDate: (v: string) => void;
  onDraftMinPrice: (v: string) => void;
  onDraftMaxPrice: (v: string) => void;
  onDraftCurrency: (v: string) => void;
  onDraftInStockOnly: (v: boolean) => void;
  onDraftSort: (v: 'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc') => void;
  onQuickCategory: (category: '' | EventCategory) => void;
  onRemoveChip: (
    key: 'search' | 'category' | 'city' | 'dateRange' | 'priceRange' | 'currency' | 'inStockOnly',
  ) => void;
  onSubmit: (e: FormEvent) => void;
  onReset: () => void;
}

export function CatalogDiscoveryBar(props: CatalogDiscoveryBarProps) {
  const { appliedFilters } = props;

  const activeChips: Array<{
    key: 'search' | 'category' | 'city' | 'dateRange' | 'priceRange' | 'currency' | 'inStockOnly';
    ariaLabel: string;
    label: string;
  }> = [];

  if (appliedFilters.search) {
    activeChips.push({
      key: 'search',
      ariaLabel: 'Remove search filter',
      label: `Search: "${appliedFilters.search}"`,
    });
  }
  if (appliedFilters.category) {
    activeChips.push({
      key: 'category',
      ariaLabel: 'Remove category filter',
      label: `Category: ${getCategoryMeta(appliedFilters.category).label}`,
    });
  }
  if (appliedFilters.city) {
    activeChips.push({
      key: 'city',
      ariaLabel: 'Remove city filter',
      label: `City: ${appliedFilters.city}`,
    });
  }
  if (appliedFilters.fromDate || appliedFilters.toDate) {
    activeChips.push({
      key: 'dateRange',
      ariaLabel: 'Remove date range filter',
      label: `Dates: ${appliedFilters.fromDate || 'Any'} → ${appliedFilters.toDate || 'Any'}`,
    });
  }
  if (appliedFilters.minPriceCents !== undefined || appliedFilters.maxPriceCents !== undefined) {
    const min =
      appliedFilters.minPriceCents !== undefined
        ? (appliedFilters.minPriceCents / 100).toFixed(2)
        : '0.00';
    const max =
      appliedFilters.maxPriceCents !== undefined
        ? (appliedFilters.maxPriceCents / 100).toFixed(2)
        : 'Any';
    activeChips.push({
      key: 'priceRange',
      ariaLabel: 'Remove price range filter',
      label: `Price: ${min} – ${max} ${appliedFilters.currency ?? ''}`.trim(),
    });
  } else if (appliedFilters.currency) {
    activeChips.push({
      key: 'currency',
      ariaLabel: 'Remove currency filter',
      label: `Currency: ${appliedFilters.currency}`,
    });
  }
  if (appliedFilters.inStockOnly) {
    activeChips.push({
      key: 'inStockOnly',
      ariaLabel: 'Remove available only filter',
      label: 'Available seats only',
    });
  }

  return (
    <section className="mb-6 flex flex-col gap-3">
      {/* Category quick-pills */}
      <div className="pill-scroll" role="group" aria-label="Quick category filter">
        {EVENT_CATEGORIES.map((cat) => {
          const active = appliedFilters.category === cat.value;
          const catMeta = cat.value ? getCategoryMeta(cat.value) : null;
          const CatIcon = catMeta?.Icon;
          return (
            <button
              key={cat.label}
              type="button"
              aria-pressed={active}
              onClick={() => props.onQuickCategory(cat.value)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                active
                  ? 'border-accent bg-accent text-on-accent shadow-xs'
                  : 'border-hairline bg-surface text-ink-muted hover:border-strong hover:text-ink'
              }`}
            >
              {CatIcon && <CatIcon size={12} aria-hidden="true" />}
              <span>{cat.value ? catMeta?.label : 'All Events'}</span>
            </button>
          );
        })}
      </div>

      {/* Main Discovery Card */}
      <form className="card grid gap-3.5 p-4" onSubmit={props.onSubmit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="field">
            <label htmlFor="search-events">Search</label>
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                id="search-events"
                type="text"
                className="input pl-9"
                placeholder="Search by title, event code, venue, or city..."
                value={props.draftSearch}
                onChange={(e) => props.onDraftSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="filter-category">Category</label>
            <select
              id="filter-category"
              className="select"
              value={props.draftCategory}
              onChange={(e) => props.onDraftCategory(e.target.value as '' | EventCategory)}
            >
              {EVENT_CATEGORIES.map((cat) => (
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
              value={props.draftCity}
              onChange={(e) => props.onDraftCity(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="sort-events">Sort By</label>
            <select
              id="sort-events"
              className="select"
              value={props.draftSort}
              onChange={(e) =>
                props.onDraftSort(
                  e.target.value as 'startsAt:asc' | 'priceCents:asc' | 'priceCents:desc',
                )
              }
            >
              <option value="startsAt:asc">Soonest First</option>
              <option value="priceCents:asc">Price: Low to High</option>
              <option value="priceCents:desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-3 border-t border-hairline pt-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.9fr_0.9fr_0.85fr_auto]">
          <div className="field">
            <label htmlFor="filter-from-date">From Date</label>
            <input
              id="filter-from-date"
              type="date"
              className="input"
              value={props.draftFromDate}
              onChange={(e) => props.onDraftFromDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-to-date">To Date</label>
            <input
              id="filter-to-date"
              type="date"
              className="input"
              value={props.draftToDate}
              onChange={(e) => props.onDraftToDate(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-min-price">Min Price</label>
            <input
              id="filter-min-price"
              type="text"
              inputMode="decimal"
              className="input tabular-nums"
              placeholder="0.00"
              value={props.draftMinPrice}
              onChange={(e) => props.onDraftMinPrice(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-max-price">Max Price</label>
            <input
              id="filter-max-price"
              type="text"
              inputMode="decimal"
              className="input tabular-nums"
              placeholder="Any"
              value={props.draftMaxPrice}
              onChange={(e) => props.onDraftMaxPrice(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="filter-currency">Currency</label>
            <select
              id="filter-currency"
              className="select"
              value={props.draftCurrency}
              onChange={(e) => props.onDraftCurrency(e.target.value)}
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
            <label className="mr-1 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-ink-muted">
              <input
                type="checkbox"
                checked={props.draftInStockOnly}
                onChange={(e) => props.onDraftInStockOnly(e.target.checked)}
              />
              Available only
            </label>
            <button type="button" className="btn btn-secondary btn-sm" onClick={props.onReset}>
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              <Search size={13} aria-hidden="true" />
              Apply
            </button>
          </div>
        </div>

        {props.filterError && (
          <div className="alert alert-error" role="alert">
            {props.filterError}
          </div>
        )}
      </form>

      {/* Active filter summary chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Active:
          </span>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-label={chip.ariaLabel}
              onClick={() => props.onRemoveChip(chip.key)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/25 bg-accent-tint px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-on-accent"
            >
              <span>{chip.label}</span>
              <X size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
