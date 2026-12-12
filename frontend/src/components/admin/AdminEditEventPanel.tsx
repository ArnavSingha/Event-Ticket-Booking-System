import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import type { EventCategory } from '../../types/api';

const SUPPORTED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;

export interface EditingEventDraft {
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
}

interface AdminEditEventPanelProps {
  draft: EditingEventDraft;
  isBusy: boolean;
  onChange: (next: EditingEventDraft) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function AdminEditEventPanel({
  draft,
  isBusy,
  onChange,
  onClose,
  onSubmit,
}: AdminEditEventPanelProps) {
  return (
    <section className="card mb-7 border-2 border-accent/25">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-hairline pb-3">
        <div>
          <h2 className="m-0 text-lg font-semibold tracking-tight text-ink">Edit Event Details</h2>
          <p className="m-0 mt-0.5 font-mono text-xs text-ink-muted">
            Editing {draft.eventCode}
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          <X size={14} aria-hidden="true" />
          Close
        </button>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
        <div className="admin-form-grid">
          <div className="field">
            <label htmlFor="edit-code">Edit Event Code</label>
            <input
              id="edit-code"
              className="input font-mono uppercase"
              required
              minLength={3}
              maxLength={32}
              value={draft.eventCode}
              onChange={(e) => onChange({ ...draft, eventCode: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-title">Edit Title</label>
            <input
              id="edit-title"
              className="input"
              required
              minLength={3}
              value={draft.title}
              onChange={(e) => onChange({ ...draft, title: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-category">Edit Category</label>
            <select
              id="edit-category"
              className="select"
              value={draft.category}
              onChange={(e) => onChange({ ...draft, category: e.target.value as EventCategory })}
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
              disabled={draft.bookedSeats > 0}
              value={draft.currency}
              onChange={(e) => onChange({ ...draft, currency: e.target.value })}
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
              className="input tabular-nums"
              required
              value={draft.totalSeats}
              onChange={(e) => onChange({ ...draft, totalSeats: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-venue">Edit Venue</label>
            <input
              id="edit-venue"
              className="input"
              required
              minLength={2}
              value={draft.venue}
              onChange={(e) => onChange({ ...draft, venue: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-city">Edit City</label>
            <input
              id="edit-city"
              className="input"
              required
              minLength={2}
              value={draft.city}
              onChange={(e) => onChange({ ...draft, city: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-starts">Edit Starts At</label>
            <input
              id="edit-starts"
              type="datetime-local"
              className="input"
              required
              value={draft.startsAt}
              onChange={(e) => onChange({ ...draft, startsAt: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="edit-ends">Edit Ends At</label>
            <input
              id="edit-ends"
              type="datetime-local"
              className="input"
              required
              value={draft.endsAt}
              onChange={(e) => onChange({ ...draft, endsAt: e.target.value })}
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
            value={draft.description}
            onChange={(e) => onChange({ ...draft, description: e.target.value })}
          />
        </div>

        <div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={isBusy}>
            Save Event Changes
          </button>
        </div>
      </form>
    </section>
  );
}
