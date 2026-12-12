import { Lock, RefreshCw, ShieldCheck, Ticket } from 'lucide-react';
import { TicketBarcode } from '../ui/TicketBarcode';

export function AuthPassShowcase() {
  return (
    <aside
      aria-label="StagePass booking guarantees"
      className="hidden flex-col justify-between gap-6 rounded-[22px] border border-hairline bg-subtle/70 p-6 md:flex"
    >
      <div>
        <span className="page-eyebrow">
          <span className="page-eyebrow-dot" aria-hidden="true" />
          StagePass Guarantee
        </span>
        <h2 className="mb-2 mt-3 text-xl font-semibold tracking-tight text-ink">
          Paper-crisp tickets backed by real transactional guarantees.
        </h2>
        <p className="m-0 text-sm text-ink-muted">
          Every seat reservation locks inventory in PostgreSQL and freezes your checkout price forever.
        </p>
      </div>

      {/* Tactile sample ticket card */}
      <div className="card overflow-hidden p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-ink">
            <Ticket size={14} className="text-accent" aria-hidden="true" />
            STAGEPASS · ADMIT
          </span>
          <span className="badge badge-success font-mono uppercase">CONFIRMED</span>
        </div>

        <div className="font-mono text-xs text-ink-muted">SYNTH-2027 · Mumbai</div>
        <div className="mt-1 text-base font-semibold tracking-tight text-ink">
          Midnight Indie Synth Live
        </div>

        <div className="ticket-perforation mt-4 flex items-center justify-between gap-3 pt-3.5">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              Reference
            </div>
            <div className="font-mono text-xs font-semibold text-ink">EVT-SAMPLE-01</div>
          </div>
          <TicketBarcode code="EVT-SAMPLE-01" className="max-w-[130px]" />
        </div>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-xs text-ink-muted">
        <li className="flex items-center gap-2">
          <Lock size={14} className="shrink-0 text-accent" aria-hidden="true" />
          <span>Atomic seat lock prevents overselling under concurrency</span>
        </li>
        <li className="flex items-center gap-2">
          <ShieldCheck size={14} className="shrink-0 text-success" aria-hidden="true" />
          <span>Price snapshot locked at purchase even if prices change later</span>
        </li>
        <li className="flex items-center gap-2">
          <RefreshCw size={14} className="shrink-0 text-accent" aria-hidden="true" />
          <span>Idempotency-key recovery prevents duplicate bookings on retry</span>
        </li>
      </ul>
    </aside>
  );
}
