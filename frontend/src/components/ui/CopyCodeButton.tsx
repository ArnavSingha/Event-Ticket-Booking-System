import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyCodeButtonProps {
  value: string;
  label?: string;
  className?: string;
}

export function CopyCodeButton({
  value,
  label = `Copy ${value}`,
  className = '',
}: CopyCodeButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <span className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        aria-label={label}
        onClick={() => void handleCopy()}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-medium transition-colors ${
          copied
            ? 'border-success/30 bg-success-bg text-success'
            : 'border-hairline bg-elevated text-ink-muted hover:border-strong hover:text-ink'
        }`}
      >
        {copied ? (
          <>
            <Check size={12} aria-hidden="true" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy size={12} aria-hidden="true" />
            <span>Copy</span>
          </>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? `${value} copied to clipboard` : ''}
      </span>
    </span>
  );
}
