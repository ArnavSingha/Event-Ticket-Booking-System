import { BookingStatus, EventStatus, Role } from '@prisma/client';
import {
  DomainConflictError,
  DomainForbiddenError,
  DomainValidationError,
} from '../../common/errors/domain-errors';
import {
  assertBookableEvent,
  assertBookingAccess,
  assertBookingOwner,
  assertCancellable,
  computeBookingRequestHash,
  computePriceSnapshot,
  generateBookingCode,
} from './booking-rules';

describe('booking-rules', () => {
  it('computes exact integer-cent price snapshot and rejects invalid numbers', () => {
    expect(computePriceSnapshot(2500, 3)).toEqual({
      unitPriceCents: 2500,
      totalPriceCents: 7500,
    });
    expect(computePriceSnapshot(0, 4)).toEqual({
      unitPriceCents: 0,
      totalPriceCents: 0,
    });
    expect(() => computePriceSnapshot(-1, 2)).toThrow(DomainValidationError);
    expect(() => computePriceSnapshot(100, 0)).toThrow(DomainValidationError);
  });

  it('generates high-entropy EVT-prefixed 16-hex-char booking code', () => {
    const code = generateBookingCode();
    expect(code).toMatch(/^EVT-[0-9A-F]{16}$/);
  });

  it('computes deterministic request hashes for idempotency checks', () => {
    const h1 = computeBookingRequestHash('evt-1', 2);
    const h2 = computeBookingRequestHash('evt-1', 2);
    const h3 = computeBookingRequestHash('evt-1', 3);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('validates bookable event state, timing, and remaining capacity with domain errors', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const future = new Date('2027-01-05T12:00:00Z');
    const past = new Date('2026-12-31T12:00:00Z');

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.PUBLISHED, startsAt: future, totalSeats: 10, bookedSeats: 7 },
        3,
        now,
      ),
    ).not.toThrow();

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.DRAFT, startsAt: future, totalSeats: 10, bookedSeats: 0 },
        1,
        now,
      ),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.CANCELLED, startsAt: future, totalSeats: 10, bookedSeats: 0 },
        1,
        now,
      ),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.PUBLISHED, startsAt: past, totalSeats: 10, bookedSeats: 0 },
        1,
        now,
      ),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.PUBLISHED, startsAt: now, totalSeats: 10, bookedSeats: 0 },
        1,
        now,
      ),
    ).toThrow(DomainConflictError);

    expect(() =>
      assertBookableEvent(
        { status: EventStatus.PUBLISHED, startsAt: future, totalSeats: 10, bookedSeats: 8 },
        3,
        now,
      ),
    ).toThrow(DomainConflictError);
  });

  it('enforces booking ownership for USER and allows ADMIN read access', () => {
    expect(() =>
      assertBookingAccess('user-1', { id: 'user-1', role: Role.USER }),
    ).not.toThrow();
    expect(() =>
      assertBookingAccess('user-1', { id: 'admin-1', role: Role.ADMIN }),
    ).not.toThrow();
    expect(() =>
      assertBookingAccess('user-1', { id: 'user-2', role: Role.USER }),
    ).toThrow(DomainForbiddenError);
  });

  it('enforces strict owner-only cancellation policy (rejects non-owners including admin)', () => {
    expect(() => assertBookingOwner('user-1', 'user-1')).not.toThrow();
    expect(() => assertBookingOwner('user-1', 'admin-1')).toThrow(DomainForbiddenError);
    expect(() => assertBookingOwner('user-1', 'user-2')).toThrow(DomainForbiddenError);
  });

  it('enforces cancellable booking status and future event start time', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    const future = new Date('2027-01-02T12:00:00Z');
    const past = new Date('2026-12-31T12:00:00Z');

    expect(() => assertCancellable(BookingStatus.CONFIRMED, future, now)).not.toThrow();
    expect(() => assertCancellable(BookingStatus.CANCELLED, future, now)).toThrow(
      DomainConflictError,
    );
    expect(() => assertCancellable(BookingStatus.CONFIRMED, past, now)).toThrow(
      DomainConflictError,
    );
  });
});
