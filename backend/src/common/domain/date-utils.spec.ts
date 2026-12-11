import { DomainValidationError } from '../errors/domain-errors';
import { parseDateFilterBound, parseTimezoneAwareDate } from './date-utils';

describe('date-utils', () => {
  it('parses timezone-aware ISO timestamps across UTC, positive, and negative offsets', () => {
    const utcFromIst = parseTimezoneAwareDate('2027-06-15T18:30:00+05:30', 'startsAt');
    expect(utcFromIst.toISOString()).toBe('2027-06-15T13:00:00.000Z');

    const utcFromEdt = parseTimezoneAwareDate('2027-06-15T09:00:00-04:00', 'startsAt');
    expect(utcFromEdt.toISOString()).toBe('2027-06-15T13:00:00.000Z');

    const utcFromZulu = parseTimezoneAwareDate('2027-06-15T13:00:00.000Z', 'startsAt');
    expect(utcFromZulu.toISOString()).toBe('2027-06-15T13:00:00.000Z');
  });

  it('accepts February 29 in leap years and rejects it in non-leap years', () => {
    expect(parseTimezoneAwareDate('2028-02-29T12:00:00Z', 'startsAt').toISOString()).toBe(
      '2028-02-29T12:00:00.000Z',
    );
    expect(parseDateFilterBound('2024-02-29', 'start').toISOString()).toBe(
      '2024-02-29T00:00:00.000Z',
    );

    expect(() => parseTimezoneAwareDate('2027-02-29T12:00:00Z', 'startsAt')).toThrow(
      DomainValidationError,
    );
    expect(() => parseTimezoneAwareDate('2100-02-29T12:00:00Z', 'startsAt')).toThrow(
      DomainValidationError,
    );
    expect(() => parseDateFilterBound('2027-02-29', 'end')).toThrow(DomainValidationError);
  });

  it('rejects impossible calendar dates (Feb 30, Feb 31, invalid month/time/offset)', () => {
    const invalidInputs = [
      '2028-02-30T12:00:00Z',
      '2028-02-31T12:00:00Z',
      '2027-04-31T12:00:00Z',
      '2027-13-01T12:00:00Z',
      '2027-00-10T12:00:00Z',
      '2027-05-10T24:00:00Z',
      '2027-05-10T12:60:00Z',
      '2027-05-10T12:00:60Z',
      '2027-05-10T12:00:00+25:00',
      '2027-05-10T12:00:00-05:99',
      '2027-06-15T18:30:00',
    ];

    for (const raw of invalidInputs) {
      expect(() => parseTimezoneAwareDate(raw, 'startsAt')).toThrow(DomainValidationError);
    }

    expect(() => parseDateFilterBound('2028-02-30', 'end')).toThrow(DomainValidationError);
    expect(() => parseDateFilterBound('2027-13-01', 'start')).toThrow(DomainValidationError);
  });

  it('expands date-only fromDate/toDate inclusively to full UTC day boundaries', () => {
    const start = parseDateFilterBound('2027-06-15', 'start');
    const end = parseDateFilterBound('2027-06-15', 'end');

    expect(start.toISOString()).toBe('2027-06-15T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-06-15T23:59:59.999Z');
  });

  it('rejects years below 100 that Date.UTC maps to 1900-1999', () => {
    expect(() => parseTimezoneAwareDate('0050-05-01T10:00:00Z', 'startsAt')).toThrow(
      DomainValidationError,
    );
    expect(() => parseTimezoneAwareDate('0099-12-31T23:59:59Z', 'startsAt')).toThrow(
      DomainValidationError,
    );
    expect(() => parseDateFilterBound('0001-01-01', 'start')).toThrow(DomainValidationError);
  });
});
