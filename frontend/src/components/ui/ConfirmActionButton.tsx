import { useState } from 'react';

interface ConfirmActionButtonProps {
  idleLabel: string;
  confirmLabel: string;
  busyLabel?: string;
  keepLabel?: string;
  isBusy?: boolean;
  onConfirm: () => void;
  size?: 'sm' | 'md';
}

export function ConfirmActionButton({
  idleLabel,
  confirmLabel,
  busyLabel = 'Working...',
  keepLabel = 'Keep',
  isBusy = false,
  onConfirm,
  size = 'sm',
}: ConfirmActionButtonProps) {
  const [armed, setArmed] = useState(false);
  const sizeClass = size === 'sm' ? 'btn-sm' : '';

  if (armed) {
    return (
      <div className="inline-flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={`btn btn-danger ${sizeClass}`}
          disabled={isBusy}
          onClick={() => {
            setArmed(false);
            onConfirm();
          }}
        >
          {isBusy ? busyLabel : confirmLabel}
        </button>
        <button
          type="button"
          className={`btn btn-secondary ${sizeClass}`}
          disabled={isBusy}
          onClick={() => setArmed(false)}
        >
          {keepLabel}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`btn btn-danger ${sizeClass}`}
      disabled={isBusy}
      onClick={() => setArmed(true)}
    >
      {idleLabel}
    </button>
  );
}
