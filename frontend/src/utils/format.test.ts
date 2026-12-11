import { describe, expect, it } from 'vitest';
import { formatDateRange, formatMoney, parseExactPriceCents } from './format';

describe('format utilities', () => {
  it('formats integer cents to currency string accurately', () => {
    expect(formatMoney(4900, 'USD')).toBe('$49.00');
    expect(formatMoney(0, 'USD')).toBe('$0.00');
    expect(formatMoney(2550, 'USD')).toBe('$25.50');
  });

  it('formats event date range cleanly', () => {
    const formatted = formatDateRange('2027-06-15T18:00:00.000Z', '2027-06-15T21:00:00.000Z');
    expect(formatted).toContain('2027');
  });

  it('parses decimal prices to exact integer cents without rounding > 2 decimal places', () => {
    expect(parseExactPriceCents('19.99')).toBe(1999);
    expect(parseExactPriceCents('25')).toBe(2500);
    expect(parseExactPriceCents('0.5')).toBe(50);
    expect(parseExactPriceCents('12.345')).toBeNull();
    expect(parseExactPriceCents('-1.00')).toBeNull();
    expect(parseExactPriceCents('')).toBeNull();
  });
});
