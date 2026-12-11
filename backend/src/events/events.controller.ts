import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BookingsService } from '../bookings/bookings.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AuthenticatedUser } from '../common/types/authenticated-user.type';
import { AddEventSeatsDto } from './dto/add-event-seats.dto';
import { AddSeatsDto } from './dto/add-seats.dto';
import { BookEventTicketsDto } from './dto/book-event-tickets.dto';
import { CreateEventDto } from './dto/create-event.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsService } from './events.service';

@Controller(['events', 'v1/events'])
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly bookingsService: BookingsService,
  ) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  list(
    @Query() query: QueryEventsDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.eventsService.listEvents(query, user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('search')
  search(
    @Query() query: QueryEventsDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.eventsService.listEvents(query, user);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.eventsService.getEventById(id, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEventDto,
  ) {
    return this.eventsService.createEvent(user.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put(':id')
  putUpdate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.updateEvent(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.updateEvent(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventsService.deleteEvent(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/book')
  bookTickets(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: BookEventTicketsDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.bookingsService.createBooking(
      user.id,
      { eventId: id, quantity: dto.tickets },
      idempotencyKey,
      { requireIdempotencyKey: idempotencyKey !== undefined },
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/add-seats')
  @HttpCode(HttpStatus.OK)
  addSeatsSpec(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddEventSeatsDto,
  ) {
    return this.eventsService.addSeats(id, { additionalSeats: dto.seats });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/seats')
  @HttpCode(HttpStatus.OK)
  addSeats(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddSeatsDto,
  ) {
    return this.eventsService.addSeats(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get(':id/bookings')
  getEventBookings(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.eventsService.getEventBookings(id, query);
  }
}
