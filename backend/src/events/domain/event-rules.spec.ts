import { EventStatus } from '@prisma/client';
import {
  DomainConflictError,
  DomainValidationError,
} from '../../common/errors/domain-errors';
import {
  assertEventPublicationSchedule,
  assertEventScheduleUpdate,
  assertEventTransition,
  calculateAvailableSeats,
  normalizeEventCode,
  validateEventDates,
} from './event-rules';

describe('event-rules', () => {
  it('validates startsAt < endsAt and rejects equal or reversed dates with DomainValidationError', () => {
    const start = new Date('2027-05-01T10:00:00Z');
    const end = new Date('2027-05-01T12:00:00Z');

    expect(() => validateEventDates(start, end)).not.toThrow();
    expect(() => validateEventDates(start, start)).toThrow(DomainValidationError);
    expect(() => validateEventDates(end, start)).toThrow(DomainValidationError);
    expect(() => validateEventDates(new Date('invalid'), end)).toThrow(DomainValidationError);
  });

  it('allows forward event status transitions and rejects reverse transitions', () => {
    expect(() => assertEventTransition(EventStatus.DRAFT, EventStatus.PUBLISHED)).not.toThrow();
    expect(() => assertEventTransition(EventStatus.DRAFT, EventStatus.CANCELLED)).not.toThrow();
    expect(() => assertEventTransition(EventStatus.PUBLISHED, EventStatus.CANCELLED)).not.toThrow();
    expect(() => assertEventTransition(EventStatus.PUBLISHED, EventStatus.PUBLISHED)).not.toThrow();

    expect(() => assertEventTransition(EventStatus.PUBLISHED, EventStatus.DRAFT)).toThrow(
      DomainConflictError,
    );
    expect(() => assertEventTransition(EventStatus.CANCELLED, EventStatus.PUBLISHED)).toThrow(
      DomainConflictError,
    );
    expect(() => assertEventTransition(EventStatus.CANCELLED, EventStatus.DRAFT)).toThrow(
      DomainConflictError,
    );
  });

  it('blocks rescheduling when bookedSeats > 0 and blocks moving schedule into the past', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const currentStart = new Date('2027-02-01T10:00:00Z');
    const currentEnd = new Date('2027-02-01T12:00:00Z');
    const newStart = new Date('2027-02-05T10:00:00Z');
    const newEnd = new Date('2027-02-05T12:00:00Z');
    const pastStart = new Date('2026-12-31T10:00:00Z');

    // Unchanged schedule when bookedSeats > 0 is allowed
    expect(() =>
      assertEventScheduleUpdate(
        { startsAt: currentStart, endsAt: currentEnd, bookedSeats: 5 },
        currentStart,
        currentEnd,
        now,
      ),
    ).not.toThrow();

    // Rescheduling when bookedSeats > 0 is rejected
    expect(() =>
      assertEventScheduleUpdate(
        { startsAt: currentStart, endsAt: currentEnd, bookedSeats: 1 },
        newStart,
        newEnd,
        now,
      ),
    ).toThrow(DomainConflictError);

    // Rescheduling when bookedSeats === 0 into the future is allowed
    expect(() =>
      assertEventScheduleUpdate(
        { startsAt: currentStart, endsAt: currentEnd, bookedSeats: 0 },
        newStart,
        newEnd,
        now,
      ),
    ).not.toThrow();

    // Moving schedule into the past is rejected even when bookedSeats === 0
    expect(() =>
      assertEventScheduleUpdate(
        { startsAt: currentStart, endsAt: currentEnd, bookedSeats: 0 },
        pastStart,
        newEnd,
        now,
      ),
    ).toThrow(DomainConflictError);
  });

  it('rejects publishing a draft event whose start time is in the past', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const pastStart = new Date('2027-01-01T11:59:59Z');
    const futureStart = new Date('2027-01-02T12:00:00Z');

    expect(() =>
      assertEventPublicationSchedule(EventStatus.DRAFT, EventStatus.PUBLISHED, pastStart, now),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertEventPublicationSchedule(EventStatus.DRAFT, EventStatus.PUBLISHED, now, now),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertEventPublicationSchedule(EventStatus.DRAFT, EventStatus.PUBLISHED, futureStart, now),
    ).not.toThrow();

    expect(() =>
      assertEventPublicationSchedule(EventStatus.PUBLISHED, EventStatus.PUBLISHED, pastStart, now),
    ).not.toThrow();
  });

  it('computes available seats safely', () => {
    expect(calculateAvailableSeats(100, 35)).toBe(65);
    expect(calculateAvailableSeats(10, 10)).toBe(0);
    expect(calculateAvailableSeats(10, 12)).toBe(0);
  });

  it('normalizes valid event codes to trimmed uppercase and rejects malformed codes', () => {
    expect(normalizeEventCode('  synth-2027  ')).toBe('SYNTH-2027');
    expect(normalizeEventCode('conf_2027_01')).toBe('CONF_2027_01');

    for (const invalid of ['', '   ', 'AB', '-BAD', 'EVT 12', 'evt/123', 'A'.repeat(33)]) {
      expect(() => normalizeEventCode(invalid)).toThrow(DomainValidationError);
    }
  });
});
