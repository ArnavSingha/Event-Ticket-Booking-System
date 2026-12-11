export const SUPPORTED_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const MAX_TICKETS_PER_BOOKING = 10;
export const MAX_EVENT_TOTAL_SEATS = 1_000_000;
export const MAX_EVENT_PRICE_CENTS = 100_000_000;
export const EVENT_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
