import { EventStatus } from '@prisma/client';
import { EVENT_CODE_REGEX } from '../../common/domain/constants';
import {
  DomainConflictError,
  DomainValidationError,
} from '../../common/errors/domain-errors';

export function normalizeEventCode(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!EVENT_CODE_REGEX.test(normalized)) {
    throw new DomainValidationError(
      'INVALID_EVENT_CODE',
      'eventCode must be 3-32 characters starting with A-Z or 0-9 and containing only A-Z, 0-9, "_", or "-"',
    );
  }
  return normalized;
}

const ALLOWED_TRANSITIONS: Record<EventStatus, ReadonlySet<EventStatus>> = {
  [EventStatus.DRAFT]: new Set([EventStatus.PUBLISHED, EventStatus.CANCELLED]),
  [EventStatus.PUBLISHED]: new Set([EventStatus.CANCELLED]),
  [EventStatus.CANCELLED]: new Set(),
};

export function validateEventDates(startsAt: Date, endsAt: Date): void {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw new DomainValidationError('INVALID_EVENT_DATE', 'Invalid event date');
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new DomainValidationError(
      'INVALID_EVENT_DATE_RANGE',
      'Event end time must be strictly after start time',
    );
  }
}

export function assertEventTransition(from: EventStatus, to: EventStatus): void {
  if (from === to) {
    return;
  }
  if (!ALLOWED_TRANSITIONS[from].has(to)) {
    throw new DomainConflictError(
      'INVALID_EVENT_STATUS_TRANSITION',
      `Cannot transition event from ${from} to ${to}`,
    );
  }
}

export function assertEventScheduleUpdate(
  current: { startsAt: Date; endsAt: Date; bookedSeats: number },
  nextStartsAt: Date,
  nextEndsAt: Date,
  now: Date,
): void {
  const scheduleChanged =
    nextStartsAt.getTime() !== current.startsAt.getTime() ||
    nextEndsAt.getTime() !== current.endsAt.getTime();

  if (!scheduleChanged) {
    return;
  }

  if (current.bookedSeats > 0) {
    throw new DomainConflictError(
      'EVENT_RESCHEDULE_BLOCKED_WITH_BOOKINGS',
      'Cannot change event schedule after tickets have been booked',
    );
  }

  if (nextStartsAt.getTime() <= now.getTime()) {
    throw new DomainConflictError(
      'EVENT_SCHEDULE_IN_PAST',
      'Event start time must be in the future',
    );
  }
}

export function assertEventPublicationSchedule(
  previousStatus: EventStatus,
  nextStatus: EventStatus | undefined,
  startsAt: Date,
  now: Date,
): void {
  if (
    nextStatus === EventStatus.PUBLISHED &&
    previousStatus !== EventStatus.PUBLISHED &&
    startsAt.getTime() <= now.getTime()
  ) {
    throw new DomainConflictError(
      'EVENT_SCHEDULE_IN_PAST',
      'Cannot publish an event whose start time is in the past',
    );
  }
}

export function calculateAvailableSeats(totalSeats: number, bookedSeats: number): number {
  return Math.max(0, totalSeats - bookedSeats);
}
