import type { FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { EventCategory, EventStatus } from '../../types/api';

const SUPPORTED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;

interface AdminCreateEventPanelProps {
  eventCode: string;
  title: string;
  description: string;
  venue: string;
  city: string;
  category: EventCategory;
  startsAt: string;
  endsAt: string;
  priceDollars: string;
  currency: string;
  totalSeats: string;
  status: EventStatus;
  creating: boolean;
  onEventCode: (v: string) => void;
  onTitle: (v: string) => void;
  onDescription: (v: string) => void;
  onVenue: (v: string) => void;
  onCity: (v: string) => void;
  onCategory: (v: EventCategory) => void;
  onStartsAt: (v: string) => void;
  onEndsAt: (v: string) => void;
  onPriceDollars: (v: string) => void;
  onCurrency: (v: string) => void;
  onTotalSeats: (v: string) => void;
  onStatus: (v: EventStatus) => void;
  onSubmit: (e: FormEvent) => void;
}

export function AdminCreateEventPanel(props: AdminCreateEventPanelProps) {
  return (
    <section className="card mb-7">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-hairline pb-3">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-tight text-ink">Create New Event</h2>
          <p className="m-0 mt-0.5 text-xs text-ink-muted">
            Assign a unique normalized event code, schedule, seat pool, and initial status.
          </p>
        </div>
      </div>

      <form onSubmit={props.onSubmit} className="flex flex-col gap-4">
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
              value={props.eventCode}
              onChange={(e) => props.onEventCode(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-title">Title</label>
            <input
              id="admin-title"
              className="input"
              required
              minLength={3}
              value={props.title}
              onChange={(e) => props.onTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-category">Category</label>
            <select
              id="admin-category"
              className="select"
              value={props.category}
              onChange={(e) => props.onCategory(e.target.value as EventCategory)}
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
              value={props.venue}
              onChange={(e) => props.onVenue(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-city">City</label>
            <input
              id="admin-city"
              className="input"
              required
              minLength={2}
              value={props.city}
              onChange={(e) => props.onCity(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-starts">Starts At</label>
            <input
              id="admin-starts"
              type="datetime-local"
              className="input"
              required
              value={props.startsAt}
              onChange={(e) => props.onStartsAt(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-ends">Ends At</label>
            <input
              id="admin-ends"
              type="datetime-local"
              className="input"
              required
              value={props.endsAt}
              onChange={(e) => props.onEndsAt(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-price">Price</label>
            <input
              id="admin-price"
              type="number"
              step="0.01"
              min="0"
              className="input tabular-nums"
              required
              value={props.priceDollars}
              onChange={(e) => props.onPriceDollars(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-currency">Currency</label>
            <select
              id="admin-currency"
              className="select"
              value={props.currency}
              onChange={(e) => props.onCurrency(e.target.value)}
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
              className="input tabular-nums"
              required
              value={props.totalSeats}
              onChange={(e) => props.onTotalSeats(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-status">Initial Status</label>
            <select
              id="admin-status"
              className="select"
              value={props.status}
              onChange={(e) => props.onStatus(e.target.value as EventStatus)}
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
            value={props.description}
            onChange={(e) => props.onDescription(e.target.value)}
          />
        </div>

        <div>
          <button type="submit" className="btn btn-primary" disabled={props.creating}>
            <Plus size={15} aria-hidden="true" />
            {props.creating ? 'Creating...' : 'Create Event'}
          </button>
        </div>
      </form>
    </section>
  );
}
