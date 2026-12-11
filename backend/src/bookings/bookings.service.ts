import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingStatus, EventStatus, Prisma } from '@prisma/client';
import { MAX_TICKETS_PER_BOOKING } from '../common/domain/constants';
import {
  DomainConflictError,
  DomainNotFoundError,
  DomainValidationError,
} from '../common/errors/domain-errors';
import { AuthenticatedUser } from '../common/types/authenticated-user.type';
import { buildPaginationMeta } from '../common/utils/pagination.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertBookableEvent,
  assertBookingAccess,
  assertBookingOwner,
  assertCancellable,
  computeBookingRequestHash,
  computePriceSnapshot,
  generateBookingCode,
} from './domain/booking-rules';
import { PUBLIC_BOOKING_SELECT } from './booking-select';
import { CreateBookingDto } from './dto/create-booking.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';

interface LockedEventForBooking {
  id: string;
  status: EventStatus;
  starts_at: Date;
  price_cents: number;
  currency: string;
  total_seats: number;
  booked_seats: number;
}

interface LockedBookingRow {
  id: string;
  status: BookingStatus;
  quantity: number;
  user_id: string;
}

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

function resolveMaxTickets(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return MAX_TICKETS_PER_BOOKING;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_TICKETS_PER_BOOKING) {
    throw new Error(
      `MAX_TICKETS_PER_BOOKING must be an integer between 1 and ${MAX_TICKETS_PER_BOOKING}`,
    );
  }
  return parsed;
}

function normalizeIdempotencyKey(raw?: string): string {
  if (raw === undefined || raw.trim() === '') {
    throw new DomainValidationError(
      'MISSING_IDEMPOTENCY_KEY',
      'Idempotency-Key header is required',
    );
  }
  const trimmed = raw.trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    throw new DomainValidationError(
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency-Key must be 8-128 characters of letters, numbers, ".", "_", ":", or "-"',
    );
  }
  return trimmed;
}

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);
  private readonly maxTicketsPerBooking: number;

  constructor(
    private readonly prisma: PrismaService,
    configService: ConfigService,
  ) {
    this.maxTicketsPerBooking = resolveMaxTickets(
      configService.get<string>('MAX_TICKETS_PER_BOOKING'),
    );
  }

  async createBooking(
    userId: string,
    dto: CreateBookingDto,
    rawIdempotencyKey?: string,
    options: { requireIdempotencyKey?: boolean } = { requireIdempotencyKey: true },
  ) {
    if (dto.quantity < 1 || dto.quantity > this.maxTicketsPerBooking) {
      throw new DomainValidationError(
        'INVALID_BOOKING_QUANTITY',
        `Ticket quantity must be between 1 and ${this.maxTicketsPerBooking}`,
      );
    }

    const shouldUseIdempotency =
      options.requireIdempotencyKey !== false || rawIdempotencyKey !== undefined;
    const idempotencyKey = shouldUseIdempotency
      ? normalizeIdempotencyKey(rawIdempotencyKey)
      : null;
    const requestHash = idempotencyKey
      ? computeBookingRequestHash(dto.eventId, dto.quantity)
      : null;

    const maxRetries = 3;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const result = await this.prisma.$transaction(async (tx) => {
          if (idempotencyKey && requestHash) {
            const preLockExisting = await this.findExistingIdempotentBooking(
              tx,
              userId,
              idempotencyKey,
              requestHash,
            );
            if (preLockExisting) {
              return { booking: preLockExisting, replayed: true };
            }
          }

          const rows = await tx.$queryRaw<LockedEventForBooking[]>`
            SELECT id, status, starts_at, price_cents, currency, total_seats, booked_seats
            FROM events
            WHERE id = ${dto.eventId}::uuid
            FOR UPDATE
          `;
          const lockedEvent = rows[0];
          if (!lockedEvent) {
            throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
          }

          // Re-check after acquiring the event row lock so a concurrent identical
          // transaction that waited on FOR UPDATE replays instead of hitting INSUFFICIENT_SEATS.
          if (idempotencyKey && requestHash) {
            const postLockExisting = await this.findExistingIdempotentBooking(
              tx,
              userId,
              idempotencyKey,
              requestHash,
            );
            if (postLockExisting) {
              return { booking: postLockExisting, replayed: true };
            }
          }

          assertBookableEvent(
            {
              status: lockedEvent.status,
              startsAt: lockedEvent.starts_at,
              totalSeats: lockedEvent.total_seats,
              bookedSeats: lockedEvent.booked_seats,
            },
            dto.quantity,
            new Date(),
          );

          const priceSnapshot = computePriceSnapshot(lockedEvent.price_cents, dto.quantity);

          await tx.event.update({
            where: { id: dto.eventId },
            data: { bookedSeats: { increment: dto.quantity } },
          });

          const created = await tx.booking.create({
            data: {
              bookingCode: generateBookingCode(),
              userId,
              eventId: dto.eventId,
              quantity: dto.quantity,
              unitPriceCents: priceSnapshot.unitPriceCents,
              totalPriceCents: priceSnapshot.totalPriceCents,
              currency: lockedEvent.currency,
              idempotencyKey,
              requestHash,
              status: BookingStatus.CONFIRMED,
            },
            select: PUBLIC_BOOKING_SELECT,
          });

          return { booking: created, replayed: false };
        }, { maxWait: 10000, timeout: 15000 });

        if (result.replayed) {
          this.logger.log(
            `Idempotent booking replay: ${result.booking.bookingCode} (user=${userId})`,
          );
        } else {
          this.logger.log(
            `Booking created: ${result.booking.bookingCode} (event=${dto.eventId}, qty=${dto.quantity}, user=${userId})`,
          );
        }
        return result.booking;
      } catch (error) {
        const isUniqueViolation =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

        if (isUniqueViolation && idempotencyKey && requestHash) {
          const committed = await this.findExistingIdempotentBooking(
            this.prisma,
            userId,
            idempotencyKey,
            requestHash,
          );
          if (committed) {
            this.logger.log(
              `Concurrent idempotent replay resolved: ${committed.bookingCode} (user=${userId})`,
            );
            return committed;
          }
        }

        if (isUniqueViolation && attempt < maxRetries) {
          this.logger.warn(`Booking code collision on attempt ${attempt}; retrying`);
          continue;
        }
        throw error;
      }
    }
  }

  private async findExistingIdempotentBooking(
    db: Prisma.TransactionClient | PrismaService,
    userId: string,
    idempotencyKey: string,
    requestHash: string,
  ) {
    const existing = await db.booking.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: {
        ...PUBLIC_BOOKING_SELECT,
        requestHash: true,
      },
    });
    if (!existing) {
      return null;
    }
    if (existing.requestHash !== requestHash) {
      throw new DomainConflictError(
        'IDEMPOTENCY_KEY_MISMATCH',
        'Idempotency-Key already used with a different booking payload',
      );
    }
    const { requestHash: _omittedHash, ...publicBooking } = existing;
    void _omittedHash;
    return publicBooking;
  }

  async getMyBookings(userId: string, query: QueryBookingsDto) {
    const where: Prisma.BookingWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
        select: PUBLIC_BOOKING_SELECT,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getBookingById(id: string, caller: AuthenticatedUser) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      select: PUBLIC_BOOKING_SELECT,
    });

    if (!booking) {
      throw new DomainNotFoundError('BOOKING_NOT_FOUND', 'Booking not found');
    }

    assertBookingAccess(booking.userId, caller);
    return booking;
  }

  async cancelBooking(id: string, caller: AuthenticatedUser) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const bookingMeta = await tx.booking.findUnique({
        where: { id },
        select: { id: true, userId: true, eventId: true },
      });
      if (!bookingMeta) {
        throw new DomainNotFoundError('BOOKING_NOT_FOUND', 'Booking not found');
      }

      assertBookingOwner(bookingMeta.userId, caller.id);

      // Always acquire Event lock before Booking lock to match createBooking/updateEvent order.
      const eventRows = await tx.$queryRaw<Array<{ id: string; starts_at: Date }>>`
        SELECT id, starts_at
        FROM events
        WHERE id = ${bookingMeta.eventId}::uuid
        FOR UPDATE
      `;
      const lockedEvent = eventRows[0];
      if (!lockedEvent) {
        throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
      }

      const bookingRows = await tx.$queryRaw<LockedBookingRow[]>`
        SELECT id, status, quantity, user_id
        FROM bookings
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      const lockedBooking = bookingRows[0];
      if (!lockedBooking) {
        throw new DomainNotFoundError('BOOKING_NOT_FOUND', 'Booking not found');
      }

      assertCancellable(lockedBooking.status, lockedEvent.starts_at, new Date());

      await tx.event.update({
        where: { id: bookingMeta.eventId },
        data: { bookedSeats: { decrement: lockedBooking.quantity } },
      });

      return tx.booking.update({
        where: { id },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: new Date(),
        },
        select: PUBLIC_BOOKING_SELECT,
      });
    }, { maxWait: 10000, timeout: 15000 });

    this.logger.log(`Booking cancelled: ${cancelled.bookingCode} by ${caller.id}`);
    return cancelled;
  }
}
