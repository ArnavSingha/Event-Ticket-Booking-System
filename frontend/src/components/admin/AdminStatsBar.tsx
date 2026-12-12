import type { EventItem } from '../../types/api';

interface AdminStatsBarProps {
  events: EventItem[];
  totalEventsCount: number;
}

export function AdminStatsBar({ events, totalEventsCount }: AdminStatsBarProps) {
  const publishedCount = events.filter((e) => e.status === 'PUBLISHED').length;
  const draftCount = events.filter((e) => e.status === 'DRAFT').length;
  const totalSeats = events.reduce((acc, e) => acc + e.totalSeats, 0);
  const bookedSeats = events.reduce((acc, e) => acc + e.bookedSeats, 0);

  const stats = [
    { label: 'Managed Events', value: String(totalEventsCount), note: `${events.length} on page` },
    { label: 'Published', value: String(publishedCount), note: 'Live on catalog' },
    { label: 'Drafts', value: String(draftCount), note: 'Awaiting publish' },
    {
      label: 'Seats Filled',
      value: `${bookedSeats} / ${totalSeats}`,
      note: 'Across visible events',
    },
  ];

  return (
    <section
      aria-label="Admin overview"
      className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      {stats.map((item) => (
        <div key={item.label} className="card p-4">
          <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
            {item.label}
          </div>
          <div className="display-num mt-1 text-2xl font-semibold text-ink">{item.value}</div>
          <div className="mt-0.5 text-xs text-ink-muted">{item.note}</div>
        </div>
      ))}
    </section>
  );
}
