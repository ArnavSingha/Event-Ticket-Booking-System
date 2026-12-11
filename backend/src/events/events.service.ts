import { Injectable, Logger } from '@nestjs/common';
import { BookingStatus, Event, EventStatus, Prisma, Role } from '@prisma/client';
import { parseDateFilterBound, parseTimezoneAwareDate } from '../common/domain/date-utils';
import { MAX_EVENT_TOTAL_SEATS } from '../common/domain/constants';
import { PUBLIC_BOOKING_SCALAR_SELECT } from '../bookings/booking-select';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  DomainConflictError,
  DomainForbiddenError,
  DomainNotFoundError,
  DomainValidationError,
} from '../common/errors/domain-errors';
import { AuthenticatedUser } from '../common/types/authenticated-user.type';
import { buildPaginationMeta, PaginationMeta } from '../common/utils/pagination.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertEventPublicationSchedule,
  assertEventScheduleUpdate,
  assertEventTransition,
  calculateAvailableSeats,
  normalizeEventCode,
  validateEventDates,
} from './domain/event-rules';
import { AddSeatsDto } from './dto/add-seats.dto';
import { CreateEventDto } from './dto/create-event.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import { UpdateEventDto } from './dto/update-event.dto';

export interface EventResponseDto extends Event {
  availableSeats: number;
}

export interface PaginatedEventsResponse {
  items: EventResponseDto[];
  meta: PaginationMeta;
}

interface LockedEventRow {
  id: string;
  total_seats: number;
  booked_seats: number;
  status: EventStatus;
  starts_at: Date;
  ends_at: Date;
  currency: string;
}

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createEvent(adminId: string, dto: CreateEventDto): Promise<EventResponseDto> {
    const startsAt = parseTimezoneAwareDate(dto.startsAt, 'startsAt');
    const endsAt = parseTimezoneAwareDate(dto.endsAt, 'endsAt');
    validateEventDates(startsAt, endsAt);

    if (startsAt.getTime() <= Date.now()) {
      throw new DomainConflictError('EVENT_SCHEDULE_IN_PAST', 'Event start time must be in the future');
    }

    if (dto.status === EventStatus.CANCELLED) {
      throw new DomainConflictError(
        'INVALID_INITIAL_EVENT_STATUS',
        'Cannot create a new event directly in CANCELLED status',
      );
    }

    const eventCode = normalizeEventCode(dto.eventCode);

    try {
      const created = await this.prisma.event.create({
        data: {
          eventCode,
          title: dto.title.trim(),
          description: dto.description.trim(),
          venue: dto.venue.trim(),
          city: dto.city.trim(),
          category: dto.category,
          startsAt,
          endsAt,
          priceCents: dto.priceCents,
          currency: dto.currency ?? 'USD',
          totalSeats: dto.totalSeats,
          bookedSeats: 0,
          status: dto.status ?? EventStatus.DRAFT,
          createdById: adminId,
        },
      });

      this.logger.log(`Event created: ${created.id} (${created.eventCode}) by admin ${adminId}`);
      return this.toResponse(created);
    } catch (error) {
      this.rethrowIfDuplicateEventCode(error, eventCode);
      throw error;
    }
  }

  async updateEvent(id: string, dto: UpdateEventDto): Promise<EventResponseDto> {
    const nextEventCode = dto.eventCode !== undefined ? normalizeEventCode(dto.eventCode) : undefined;
    let result: { updated: Event; cancelledBookingsCount: number };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockEventRow(tx, id);

        if (locked.status === EventStatus.CANCELLED) {
          throw new DomainConflictError(
            'EVENT_ALREADY_CANCELLED',
            'Cancelled events are immutable and cannot be modified',
          );
        }

        if (dto.status !== undefined) {
          assertEventTransition(locked.status, dto.status);
        }

        const nextStartsAt = dto.startsAt
          ? parseTimezoneAwareDate(dto.startsAt, 'startsAt')
          : locked.starts_at;
        const nextEndsAt = dto.endsAt
          ? parseTimezoneAwareDate(dto.endsAt, 'endsAt')
          : locked.ends_at;
        validateEventDates(nextStartsAt, nextEndsAt);

        const now = new Date();
        assertEventScheduleUpdate(
          {
            startsAt: locked.starts_at,
            endsAt: locked.ends_at,
            bookedSeats: locked.booked_seats,
          },
          nextStartsAt,
          nextEndsAt,
          now,
        );
        assertEventPublicationSchedule(locked.status, dto.status, nextStartsAt, now);

        if (dto.currency !== undefined && dto.currency !== locked.currency && locked.booked_seats > 0) {
          throw new DomainConflictError(
            'CURRENCY_CHANGE_BLOCKED',
            'Cannot change currency after tickets have been booked',
          );
        }

        if (dto.totalSeats !== undefined && dto.totalSeats < locked.booked_seats) {
          throw new DomainConflictError(
            'CAPACITY_BELOW_BOOKED_SEATS',
            `totalSeats (${dto.totalSeats}) cannot be less than bookedSeats (${locked.booked_seats})`,
          );
        }

        const isCancellingEvent = dto.status === EventStatus.CANCELLED;

        let cancelledBookingsCount = 0;
        if (isCancellingEvent) {
          const res = await tx.booking.updateMany({
            where: { eventId: id, status: BookingStatus.CONFIRMED },
            data: { status: BookingStatus.CANCELLED, cancelledAt: new Date() },
          });
          cancelledBookingsCount = res.count;
        }

        const updated = await tx.event.update({
          where: { id },
          data: {
            eventCode: nextEventCode,
            title: dto.title?.trim(),
            description: dto.description?.trim(),
            venue: dto.venue?.trim(),
            city: dto.city?.trim(),
            category: dto.category,
            startsAt: dto.startsAt ? nextStartsAt : undefined,
            endsAt: dto.endsAt ? nextEndsAt : undefined,
            priceCents: dto.priceCents,
            currency: dto.currency,
            totalSeats: dto.totalSeats,
            status: dto.status,
            bookedSeats: isCancellingEvent ? 0 : undefined,
          },
        });

        return { updated, cancelledBookingsCount };
      });
    } catch (error) {
      if (nextEventCode !== undefined) {
        this.rethrowIfDuplicateEventCode(error, nextEventCode);
      }
      throw error;
    }

    if (result.cancelledBookingsCount > 0) {
      this.logger.log(
        `Event ${id} cancelled; cascade-cancelled ${result.cancelledBookingsCount} confirmed booking(s)`,
      );
    } else {
      this.logger.log(`Event updated: ${id} (status=${result.updated.status})`);
    }
    return this.toResponse(result.updated);
  }

  async deleteEvent(id: string): Promise<{ deleted: true; id: string }> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockEventRow(tx, id);
      const bookingCount = await tx.booking.count({ where: { eventId: id } });
      if (bookingCount > 0) {
        throw new DomainConflictError(
          'EVENT_HAS_BOOKINGS',
          'Cannot delete an event with existing booking history; cancel the event instead',
        );
      }
      await tx.event.delete({ where: { id } });
    });

    this.logger.log(`Event deleted: ${id}`);
    return { deleted: true, id };
  }

  async addSeats(id: string, dto: AddSeatsDto): Promise<EventResponseDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockEventRow(tx, id);
      if (locked.status === EventStatus.CANCELLED) {
        throw new DomainConflictError(
          'EVENT_ALREADY_CANCELLED',
          'Cannot add seats to a cancelled event',
        );
      }

      if (locked.total_seats + dto.additionalSeats > MAX_EVENT_TOTAL_SEATS) {
        throw new DomainValidationError(
          'MAX_CAPACITY_EXCEEDED',
          `totalSeats cannot exceed ${MAX_EVENT_TOTAL_SEATS}`,
        );
      }

      return tx.event.update({
        where: { id },
        data: {
          totalSeats: { increment: dto.additionalSeats },
        },
      });
    });

    this.logger.log(`Added ${dto.additionalSeats} seats to event ${id} (total=${updated.totalSeats})`);
    return this.toResponse(updated);
  }

  async listEvents(
    query: QueryEventsDto,
    caller?: AuthenticatedUser,
  ): Promise<PaginatedEventsResponse> {
    const isAdmin = caller?.role === Role.ADMIN;

    if (!isAdmin && query.status !== undefined && query.status !== EventStatus.PUBLISHED) {
      throw new DomainForbiddenError(
        'NON_ADMIN_STATUS_FILTER',
        'Only admins can filter non-published events',
      );
    }

    if (!isAdmin && query.includePast) {
      throw new DomainForbiddenError(
        'NON_ADMIN_PAST_FILTER',
        'Only admins can include past events in listings',
      );
    }

    const parsedFrom = query.fromDate ? parseDateFilterBound(query.fromDate, 'start') : undefined;
    const parsedTo = query.toDate ? parseDateFilterBound(query.toDate, 'end') : undefined;

    if (parsedFrom && parsedTo && parsedFrom > parsedTo) {
      throw new DomainValidationError(
        'INVALID_DATE_RANGE_FILTER',
        'fromDate must be before or equal to toDate',
      );
    }

    if (
      (query.minPriceCents !== undefined || query.maxPriceCents !== undefined) &&
      !query.currency
    ) {
      throw new DomainValidationError(
        'CURRENCY_REQUIRED_FOR_PRICE_FILTER',
        'currency must be specified when filtering by minPriceCents or maxPriceCents',
      );
    }

    if (
      query.minPriceCents !== undefined &&
      query.maxPriceCents !== undefined &&
      query.minPriceCents > query.maxPriceCents
    ) {
      throw new DomainValidationError(
        'INVALID_PRICE_RANGE_FILTER',
        'minPriceCents must be less than or equal to maxPriceCents',
      );
    }

    const where: Prisma.EventWhereInput = {};

    if (query.status !== undefined) {
      where.status = query.status;
    } else if (!isAdmin) {
      where.status = EventStatus.PUBLISHED;
    }

    if (query.category) {
      where.category = query.category;
    }

    if (query.city) {
      where.city = { equals: query.city.trim(), mode: 'insensitive' };
    }

    const searchTerm = query.search?.trim();
    if (searchTerm) {
      where.OR = [
        { eventCode: { contains: searchTerm, mode: 'insensitive' } },
        { title: { contains: searchTerm, mode: 'insensitive' } },
        { description: { contains: searchTerm, mode: 'insensitive' } },
        { venue: { contains: searchTerm, mode: 'insensitive' } },
        { city: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    const now = new Date();
    const effectiveFrom = query.includePast
      ? parsedFrom
      : parsedFrom && parsedFrom > now
        ? parsedFrom
        : now;

    if (effectiveFrom || parsedTo) {
      where.startsAt = {
        ...(effectiveFrom ? (query.includePast ? { gte: effectiveFrom } : { gt: effectiveFrom }) : {}),
        ...(parsedTo ? { lte: parsedTo } : {}),
      };
    }

    if (query.currency) {
      where.currency = query.currency;
    }

    if (query.minPriceCents !== undefined || query.maxPriceCents !== undefined) {
      where.priceCents = {
        gte: query.minPriceCents,
        lte: query.maxPriceCents,
      };
    }

    if (query.inStockOnly) {
      where.bookedSeats = {
        lt: this.prisma.event.fields.totalSeats,
      };
    }

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.event.count({ where }),
    ]);

    return {
      items: items.map((event) => this.toResponse(event)),
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getEventById(id: string, caller?: AuthenticatedUser): Promise<EventResponseDto> {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event) {
      throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
    }

    if (event.status === EventStatus.DRAFT && caller?.role !== Role.ADMIN) {
      throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
    }

    return this.toResponse(event);
  }

  async getEventBookings(eventId: string, query: PaginationQueryDto) {
    const exists = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true },
    });
    if (!exists) {
      throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
    }

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where: { eventId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
        select: {
          ...PUBLIC_BOOKING_SCALAR_SELECT,
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      this.prisma.booking.count({ where: { eventId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  private rethrowIfDuplicateEventCode(error: unknown, eventCode: string): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new DomainConflictError(
        'EVENT_CODE_CONFLICT',
        `Event code '${eventCode}' already exists`,
      );
    }
  }

  private async lockEventRow(tx: Prisma.TransactionClient, id: string): Promise<LockedEventRow> {
    const rows = await tx.$queryRaw<LockedEventRow[]>`
      SELECT id, total_seats, booked_seats, status, starts_at, ends_at, currency
      FROM events
      WHERE id = ${id}::uuid
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked) {
      throw new DomainNotFoundError('EVENT_NOT_FOUND', 'Event not found');
    }
    return locked;
  }

  private toResponse(event: Event): EventResponseDto {
    return {
      ...event,
      availableSeats: calculateAvailableSeats(event.totalSeats, event.bookedSeats),
    };
  }
}
