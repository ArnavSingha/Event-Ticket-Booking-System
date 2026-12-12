import { useMemo } from 'react';

interface TicketBarcodeProps {
  code: string;
  className?: string;
}

export function TicketBarcode({ code, className = '' }: TicketBarcodeProps) {
  const bars = useMemo(() => {
    const result: Array<{ x: number; w: number; opacity: number }> = [];
    let x = 0;
    let seed = 2166136261;
    for (let i = 0; i < code.length; i += 1) {
      seed ^= code.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    for (let i = 0; i < 28; i += 1) {
      seed = Math.imul(seed ^ (i + 17), 1664525) + 1013904223;
      const roll = Math.abs(seed) % 3;
      const w = roll === 0 ? 2 : roll === 1 ? 3.5 : 5;
      const gap = (Math.abs(seed >> 3) % 2) === 0 ? 2 : 3.5;
      const opacity = i % 5 === 0 ? 0.55 : 0.85;
      result.push({ x, w, opacity });
      x += w + gap;
    }
    return { items: result, totalWidth: Math.max(120, Math.ceil(x)) };
  }, [code]);

  return (
    <svg
      role="img"
      aria-label={`Ticket barcode for ${code}`}
      viewBox={`0 0 ${bars.totalWidth} 28`}
      className={`h-7 w-full max-w-[180px] text-ink ${className}`}
      preserveAspectRatio="none"
    >
      {bars.items.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.w}
          height={28}
          rx={0.75}
          fill="currentColor"
          opacity={bar.opacity}
        />
      ))}
    </svg>
  );
}
