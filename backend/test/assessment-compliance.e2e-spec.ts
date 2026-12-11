import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BookingStatus, EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Assessment Compliance Contracts & Rules (/api/*) (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let aliceToken: string;
  let bobToken: string;

  const futureStart = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString();
  const futureEnd = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000 + 3 * 3600 * 1000).toISOString();

  beforeAll(async () => {
    assertSafeTestDatabase();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = moduleRef.get(PrismaService);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);

    await prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: await argon2.hash('AdminPass123!'),
        role: Role.ADMIN,
      },
    });

    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken as string;

    const aliceReg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Alice', email: 'alice@example.com', password: 'UserPass123!' })
      .expect(201);
    aliceToken = aliceReg.body.accessToken as string;

    const bobReg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'UserPass123!' })
      .expect(201);
    bobToken = bobReg.body.accessToken as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('normalizes unique eventCode, enforces case-insensitive uniqueness sequentially & concurrently (409), and validates PUT update', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: '  rock-fest-27  ',
        title: 'Rock Fest 2027',
        description: 'Stadium rock night with live lights.',
        venue: 'City Bowl',
        city: 'Mumbai',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 3500,
        currency: 'USD',
        totalSeats: 100,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    expect(createRes.body.eventCode).toBe('ROCK-FEST-27');

    // Case/whitespace duplicate fails 409
    const dupRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'ROCK-FEST-27',
        title: 'Duplicate Code Event',
        description: 'Should fail on duplicate event code.',
        venue: 'Hall B',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 50,
      })
      .expect(409);
    expect(dupRes.body.code).toBe('EVENT_CODE_CONFLICT');

    // Concurrent duplicate creations with same normalized code produce exactly one 201 and one 409
    const race = await Promise.all([
      request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'race-code-27',
          title: 'Concurrent Code A',
          description: 'First concurrent creation attempt.',
          venue: 'Arena',
          city: 'Delhi',
          category: EventCategory.CONFERENCE,
          startsAt: futureStart,
          endsAt: futureEnd,
          priceCents: 1500,
          currency: 'USD',
          totalSeats: 40,
        }),
      request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: '  RACE-CODE-27 ',
          title: 'Concurrent Code B',
          description: 'Second concurrent creation attempt.',
          venue: 'Arena',
          city: 'Delhi',
          category: EventCategory.CONFERENCE,
          startsAt: futureStart,
          endsAt: futureEnd,
          priceCents: 1500,
          currency: 'USD',
          totalSeats: 40,
        }),
    ]);

    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);

    const secondEventId = race.find((r) => r.status === 201)?.body.id as string;

    // Updating eventCode onto an existing code fails 409; updating to a unique lowercase code normalizes and succeeds via PUT
    await request(app.getHttpServer())
      .put(`/api/events/${secondEventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'rock-fest-27' })
      .expect(409);

    const updated = await request(app.getHttpServer())
      .put(`/api/events/${secondEventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'updated-code-27', title: 'Updated via PUT' })
      .expect(200);
    expect(updated.body.eventCode).toBe('UPDATED-CODE-27');
    expect(updated.body.title).toBe('Updated via PUT');
  });

  it('supports /api/events/search, /api/events/:id/add-seats ({ seats }), /api/events/:id/book ({ tickets }), and owner-only cancel', async () => {
    const evRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'TDD-SPEC-01',
        title: 'Spec Contract Conf',
        description: 'Testing exact assessment endpoints.',
        venue: 'Expo Hall',
        city: 'Bengaluru',
        category: EventCategory.CONFERENCE,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 5000,
        currency: 'USD',
        totalSeats: 10,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    const eventId = evRes.body.id as string;

    // /api/events/search matches before /:id route and finds by title or eventCode
    const searchRes = await request(app.getHttpServer())
      .get('/api/events/search?search=TDD-SPEC-01&category=CONFERENCE&currency=USD&maxPriceCents=6000')
      .expect(200);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].id).toBe(eventId);

    // /api/events/:id/add-seats enforces ADMIN and validates { seats }
    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ seats: 25 })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 25 })
      .expect(400);

    const seatsAdded = await request(app.getHttpServer())
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 25 })
      .expect(200);
    expect(seatsAdded.body.totalSeats).toBe(35);

    // /api/events/:id/book accepts { tickets } cleanly and rejects invalid counts
    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 0 })
      .expect(400);

    const booked = await request(app.getHttpServer())
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 3 })
      .expect(201);
    expect(booked.body.quantity).toBe(3);
    expect(booked.body.totalPriceCents).toBe(15000);

    const myBookings = await request(app.getHttpServer())
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(myBookings.body.items).toHaveLength(1);
    expect(myBookings.body.items[0].event.eventCode).toBe('TDD-SPEC-01');

    // Owner-only cancellation: ADMIN attempting to cancel Alice's booking receives 403; capacity unchanged
    await request(app.getHttpServer())
      .post(`/api/bookings/${booked.body.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    // Bob cannot cancel Alice's booking either
    await request(app.getHttpServer())
      .post(`/api/bookings/${booked.body.id}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    const stillBookedEvent = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(stillBookedEvent.bookedSeats).toBe(3);
    const stillConfirmed = await prisma.booking.findUniqueOrThrow({
      where: { id: booked.body.id },
    });
    expect(stillConfirmed.status).toBe(BookingStatus.CONFIRMED);

    // Owner cancels successfully and restores seats
    const cancelled = await request(app.getHttpServer())
      .post(`/api/bookings/${booked.body.id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(cancelled.body.status).toBe(BookingStatus.CANCELLED);

    const afterOwnerCancel = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(afterOwnerCancel.bookedSeats).toBe(0);
  });

  it('enforces DELETE /api/events/:id RBAC, 404, 409 conflict with confirmed/cancelled bookings, and clean deletion without bookings', async () => {
    const unbookedRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'DEL-EMPTY-01',
        title: 'Deletable Event',
        description: 'Has zero bookings and can be safely deleted.',
        venue: 'Room 1',
        city: 'Pune',
        category: EventCategory.WORKSHOP,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 20,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    const unbookedId = unbookedRes.body.id as string;

    // Non-admin blocked
    await request(app.getHttpServer())
      .delete(`/api/events/${unbookedId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(403);

    // Missing UUID returns 404
    await request(app.getHttpServer())
      .delete(`/api/events/${randomUUID()}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Event with CONFIRMED booking returns 409 and preserves history
    await request(app.getHttpServer())
      .post(`/api/events/${unbookedId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 1 })
      .expect(201);

    const conflictConfirmed = await request(app.getHttpServer())
      .delete(`/api/events/${unbookedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect(conflictConfirmed.body.code).toBe('EVENT_HAS_BOOKINGS');

    // Event with only CANCELLED booking ALSO returns 409 and preserves history
    const bookingsOfEvent = await prisma.booking.findMany({ where: { eventId: unbookedId } });
    await request(app.getHttpServer())
      .post(`/api/bookings/${bookingsOfEvent[0].id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/events/${unbookedId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    expect(await prisma.booking.count({ where: { eventId: unbookedId } })).toBe(1);

    // Separate event with zero bookings is deleted cleanly
    const cleanRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'DEL-CLEAN-02',
        title: 'Clean Deletable Event',
        description: 'Zero bookings at all.',
        venue: 'Room 2',
        city: 'Pune',
        category: EventCategory.WORKSHOP,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 15,
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/events/${cleanRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(await prisma.event.findUnique({ where: { id: cleanRes.body.id } })).toBeNull();
  });
});
