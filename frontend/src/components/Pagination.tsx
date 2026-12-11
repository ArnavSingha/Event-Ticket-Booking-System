import type { PaginationMeta } from '../types/api';

interface PaginationProps {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
}

export function Pagination({ meta, onPageChange }: PaginationProps) {
  if (meta.totalPages <= 1) {
    return null;
  }

  return (
    <nav aria-label="Pagination" className="mt-7 flex items-center justify-center gap-3">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={meta.page <= 1}
        onClick={() => onPageChange(meta.page - 1)}
      >
        Previous
      </button>
      <span className="tabular-nums text-sm text-slate-600">
        Page {meta.page} of {meta.totalPages} ({meta.total} total)
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={meta.page >= meta.totalPages}
        onClick={() => onPageChange(meta.page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
