import { BookingStatus, EventStatus, Role } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import {
  DomainConflictError,
  DomainForbiddenError,
  DomainValidationError,
} from '../../common/errors/domain-errors';

export interface LockableEventSnapshot {
  status: EventStatus;
  startsAt: Date;
  totalSeats: number;
  bookedSeats: number;
}

export function computePriceSnapshot(
  unitPriceCents: number,
  quantity: number,
): { unitPriceCents: number; totalPriceCents: number } {
  if (unitPriceCents < 0 || !Number.isInteger(unitPriceCents)) {
    throw new DomainValidationError('INVALID_UNIT_PRICE', 'Invalid unit price');
  }
  if (quantity < 1 || !Number.isInteger(quantity)) {
    throw new DomainValidationError('INVALID_QUANTITY', 'Quantity must be a positive integer');
  }
  return {
    unitPriceCents,
    totalPriceCents: unitPriceCents * quantity,
  };
}

export function generateBookingCode(): string {
  // 8 random bytes (64 bits) rendered as 16 uppercase hex characters
  return `EVT-${randomBytes(8).toString('hex').toUpperCase()}`;
}

export function computeBookingRequestHash(eventId: string, quantity: number): string {
  return createHash('sha256').update(`${eventId}:${quantity}`).digest('hex');
}

export function assertBookableEvent(
  event: LockableEventSnapshot,
  quantity: number,
  now: Date,
): void {
  if (event.status !== EventStatus.PUBLISHED) {
    throw new DomainConflictError(
      'EVENT_NOT_PUBLISHED',
      `Cannot book tickets for an event with status ${event.status}`,
    );
  }
  if (event.startsAt.getTime() <= now.getTime()) {
    throw new DomainConflictError(
      'EVENT_ALREADY_STARTED',
      'Cannot book tickets after the event has started',
    );
  }
  const availableSeats = event.totalSeats - event.bookedSeats;
  if (quantity > availableSeats) {
    throw new DomainConflictError(
      'INSUFFICIENT_SEATS',
      availableSeats <= 0
        ? 'Event is sold out'
        : `Only ${availableSeats} seat(s) remaining for this event`,
    );
  }
}

export function assertBookingAccess(
  bookingUserId: string,
  caller: { id: string; role: Role },
): void {
  if (caller.role === Role.ADMIN) {
    return;
  }
  if (bookingUserId !== caller.id) {
    throw new DomainForbiddenError(
      'BOOKING_ACCESS_DENIED',
      'You do not have access to this booking',
    );
  }
}

export function assertBookingOwner(bookingUserId: string, callerId: string): void {
  if (bookingUserId !== callerId) {
    throw new DomainForbiddenError(
      'BOOKING_CANCELLATION_DENIED',
      'Only the booking owner can cancel this booking',
    );
  }
}

export function assertCancellable(
  bookingStatus: BookingStatus,
  eventStartsAt: Date,
  now: Date,
): void {
  if (bookingStatus === BookingStatus.CANCELLED) {
    throw new DomainConflictError('BOOKING_ALREADY_CANCELLED', 'Booking has already been cancelled');
  }
  if (eventStartsAt.getTime() <= now.getTime()) {
    throw new DomainConflictError(
      'EVENT_ALREADY_STARTED',
      'Cannot cancel a booking after the event has started',
    );
  }
}
