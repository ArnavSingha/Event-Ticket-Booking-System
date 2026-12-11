import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Events Admin & Seat Management (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let userToken: string;
  let userId: string;

  const futureStart = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const futureEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 3 * 3600 * 1000).toISOString();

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

    const adminHash = await argon2.hash('AdminPass123!');
    const admin = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: adminHash,
        role: Role.ADMIN,
      },
    });
    adminId = admin.id;

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken as string;

    const userReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Regular User', email: 'user@example.com', password: 'UserPass123!' })
      .expect(201);
    userToken = userReg.body.accessToken as string;
    userId = userReg.body.user.id as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows ADMIN to create event, enforces validation, and blocks USER with 403', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        eventCode: 'UNAUTH-01',
        title: 'Unauthorized Event',
        description: 'Should fail for regular user',
        venue: 'Hall A',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1500,
        currency: 'USD',
        totalSeats: 50,
      })
      .expect(403);

    // Invalid date bounds, negative price, invalid currency
    await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'BAD-DATE-01',
        title: 'Bad Dates',
        description: 'Reversed dates should return 400',
        venue: 'Hall A',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureEnd,
        endsAt: futureStart,
        priceCents: 1500,
        currency: 'USD',
        totalSeats: 50,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'BAD-CUR-01',
        title: 'Bad Currency',
        description: 'Invalid currency code',
        venue: 'Hall A',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: -10,
        currency: 'usd',
        totalSeats: 0,
      })
      .expect(400);

    const created = await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'TECH-2027',
        title: 'Tech Conf 2027',
        description: 'Annual software engineering conference.',
        venue: 'Main Convention Hall',
        city: 'Bengaluru',
        category: EventCategory.CONFERENCE,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 4500,
        currency: 'USD',
        totalSeats: 100,
      })
      .expect(201);

    expect(created.body.status).toBe(EventStatus.DRAFT);
    expect(created.body.availableSeats).toBe(100);
    expect(created.body.bookedSeats).toBe(0);
  });

  it('adds seats atomically, prevents lowering totalSeats below bookedSeats, and enforces status transitions', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'JAZZ-2027',
        title: 'Jazz Night',
        description: 'Live acoustic quartet performance.',
        venue: 'Blue Note Room',
        city: 'Mumbai',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 3000,
        currency: 'USD',
        totalSeats: 20,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    const eventId = created.body.id as string;

    // Add 15 seats
    const added = await request(app.getHttpServer())
      .post(`/api/v1/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 15 })
      .expect(200);

    expect(added.body.totalSeats).toBe(35);
    expect(added.body.availableSeats).toBe(35);

    // Non-positive addition fails 400
    await request(app.getHttpServer())
      .post(`/api/v1/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 0 })
      .expect(400);

    // Simulate 10 booked seats + 1 confirmed booking
    await prisma.event.update({ where: { id: eventId }, data: { bookedSeats: 10 } });
    await prisma.booking.create({
      data: {
        bookingCode: 'EVT-TEST0001',
        userId,
        eventId,
        quantity: 10,
        unitPriceCents: 3000,
        totalPriceCents: 30000,
        currency: 'USD',
      },
    });

    // Cannot reduce totalSeats below bookedSeats (10)
    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ totalSeats: 9 })
      .expect(409);

    // Admin can list event bookings, USER cannot
    await request(app.getHttpServer())
      .get(`/api/v1/events/${eventId}/bookings`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    const eventBookings = await request(app.getHttpServer())
      .get(`/api/v1/events/${eventId}/bookings`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(eventBookings.body.items).toHaveLength(1);
    expect(eventBookings.body.items[0]).not.toHaveProperty('idempotencyKey');
    expect(eventBookings.body.items[0]).not.toHaveProperty('requestHash');

    // Invalid reverse transition PUBLISHED -> DRAFT fails 409
    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: EventStatus.DRAFT })
      .expect(409);

    // Rescheduling event once bookedSeats > 0 is blocked (409)
    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        startsAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000 + 3 * 3600 * 1000).toISOString(),
      })
      .expect(409);

    // Cancelling event atomically cancels CONFIRMED bookings and resets bookedSeats = 0
    const cancelledEvent = await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: EventStatus.CANCELLED })
      .expect(200);

    expect(cancelledEvent.body.status).toBe(EventStatus.CANCELLED);
    expect(cancelledEvent.body.bookedSeats).toBe(0);

    const snapshotBeforeAttempt = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });

    const refreshedBooking = await prisma.booking.findFirst({ where: { eventId } });
    expect(refreshedBooking?.status).toBe('CANCELLED');

    // Adding seats to CANCELLED event fails 409; transitioning back to PUBLISHED fails 409
    await request(app.getHttpServer())
      .post(`/api/v1/events/${eventId}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 5 })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: EventStatus.PUBLISHED })
      .expect(409);

    // Repeating status: CANCELLED alongside mutations (or alone) MUST be rejected with 409 and preserve every field
    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: EventStatus.CANCELLED,
        title: 'Tampered Cancelled Title',
        priceCents: 0,
        currency: 'EUR',
        totalSeats: 999,
      })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/api/v1/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: EventStatus.CANCELLED })
      .expect(409);

    const snapshotAfterAttempt = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(snapshotAfterAttempt).toEqual(snapshotBeforeAttempt);
  });

  it('rejects unsupported currencies and handles concurrent booking + event cancellation cleanly', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'UNSUP-CUR-01',
        title: 'Unsupported Currency',
        description: 'Should reject XYZ currency',
        venue: 'Hall',
        city: 'Pune',
        category: EventCategory.OTHER,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1000,
        currency: 'XYZ',
        totalSeats: 10,
      })
      .expect(400);

    const created = await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'RACE-CAN-01',
        title: 'Cancel Race Event',
        description: 'Concurrent booking and cancellation',
        venue: 'Arena',
        city: 'Delhi',
        category: EventCategory.SPORTS,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 2000,
        currency: 'INR',
        totalSeats: 10,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    const eventId = created.body.id as string;

    const [bookRes, cancelRes] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', 'admin-cancel-race-key-1')
        .send({ eventId, quantity: 2 }),
      request(app.getHttpServer())
        .patch(`/api/v1/events/${eventId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: EventStatus.CANCELLED }),
    ]);

    expect(cancelRes.status).toBe(200);
    expect([201, 409]).toContain(bookRes.status);

    const finalEvent = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    expect(finalEvent.status).toBe(EventStatus.CANCELLED);
    expect(finalEvent.bookedSeats).toBe(0);

    const confirmedCount = await prisma.booking.count({
      where: { eventId, status: 'CONFIRMED' },
    });
    expect(confirmedCount).toBe(0);
  });

  it('rejects publishing a draft event whose start time is already in the past', async () => {
    const pastDraft = await prisma.event.create({
      data: {
        eventCode: 'PAST-DRAFT-01',
        title: 'Stale Past Draft',
        description: 'Created earlier for a date that has now passed',
        venue: 'Legacy Hall',
        city: 'Mumbai',
        category: EventCategory.CONFERENCE,
        startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 20,
        bookedSeats: 0,
        status: EventStatus.DRAFT,
        createdById: adminId,
      },
    });

    const publishRes = await request(app.getHttpServer())
      .patch(`/api/v1/events/${pastDraft.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: EventStatus.PUBLISHED })
      .expect(409);

    expect(publishRes.body.code).toBe('EVENT_SCHEDULE_IN_PAST');

    const persisted = await prisma.event.findUniqueOrThrow({ where: { id: pastDraft.id } });
    expect(persisted.status).toBe(EventStatus.DRAFT);

    // Cumulative addSeats cannot exceed 1,000,000 totalSeats limit
    const largeEvent = await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'MEGA-2027',
        title: 'Mega Stadium Event',
        description: 'Near maximum total seats capacity test',
        venue: 'National Bowl',
        city: 'Delhi',
        category: EventCategory.SPORTS,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 950_000,
        status: EventStatus.PUBLISHED,
      })
      .expect(201);

    const overflowRes = await request(app.getHttpServer())
      .post(`/api/v1/events/${largeEvent.body.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 60_000 })
      .expect(400);

    expect(overflowRes.body.code).toBe('MAX_CAPACITY_EXCEEDED');
  });
});
