import { DomainValidationError } from '../errors/domain-errors';

const ISO_WITH_TZ_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

function assertValidCalendarDate(year: number, month: number, day: number, fieldName: string): void {
  if (year < 100) {
    throw new DomainValidationError(
      'INVALID_CALENDAR_DATE',
      `${fieldName} year must be >= 0100`,
    );
  }
  if (month < 1 || month > 12) {
    throw new DomainValidationError('INVALID_CALENDAR_DATE', `${fieldName} has an invalid month`);
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new DomainValidationError(
      'INVALID_CALENDAR_DATE',
      `${fieldName} has an invalid day for ${year}-${String(month).padStart(2, '0')}`,
    );
  }
}

export function parseTimezoneAwareDate(raw: string, fieldName: string): Date {
  const trimmed = raw.trim();
  const match = ISO_WITH_TZ_REGEX.exec(trimmed);
  if (!match) {
    throw new DomainValidationError(
      'INVALID_TIMESTAMP_TIMEZONE',
      `${fieldName} must be an ISO-8601 timestamp with an explicit timezone offset (Z or ±HH:MM)`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const ms = match[7] ? Number(match[7].padEnd(3, '0')) : 0;

  assertValidCalendarDate(year, month, day, fieldName);

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    throw new DomainValidationError(
      'INVALID_TIME_COMPONENT',
      `${fieldName} contains out-of-range hour, minute, or second`,
    );
  }

  let offsetMinutes = 0;
  if (match[8] !== 'Z') {
    const sign = match[9] === '+' ? 1 : -1;
    const tzHour = Number(match[10]);
    const tzMinute = Number(match[11]);
    if (tzHour < 0 || tzHour > 23 || tzMinute < 0 || tzMinute > 59) {
      throw new DomainValidationError(
        'INVALID_TIMEZONE_OFFSET',
        `${fieldName} contains an invalid timezone offset`,
      );
    }
    offsetMinutes = sign * (tzHour * 60 + tzMinute);
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMinutes * 60_000;
  return new Date(utcMs);
}

export function parseDateFilterBound(raw: string, bound: 'start' | 'end'): Date {
  const trimmed = raw.trim();
  const dateOnlyMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const fieldName = bound === 'start' ? 'fromDate' : 'toDate';
    assertValidCalendarDate(year, month, day, fieldName);

    const utcMs =
      bound === 'start'
        ? Date.UTC(year, month - 1, day, 0, 0, 0, 0)
        : Date.UTC(year, month - 1, day, 23, 59, 59, 999);
    return new Date(utcMs);
  }

  return parseTimezoneAwareDate(trimmed, bound === 'start' ? 'fromDate' : 'toDate');
}
