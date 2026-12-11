import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BookingStatus, EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Bookings Idempotency (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let aliceToken: string;
  let bobToken: string;

  const futureStart = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  const futureEnd = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000 + 3 * 3600 * 1000);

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

    const admin = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: await argon2.hash('AdminPass123!'),
        role: Role.ADMIN,
      },
    });
    adminId = admin.id;

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken as string;

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice', email: 'alice@example.com', password: 'UserPass123!' })
      .expect(201);
    aliceToken = alice.body.accessToken as string;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'UserPass123!' })
      .expect(201);
    bobToken = bob.body.accessToken as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('replays identical booking on retry, preserves seats, and rejects payload mismatch with 409', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'IDEM-01',
        title: 'Idempotent Show',
        description: 'Testing sequential and mismatched idempotency keys',
        venue: 'Hall 1',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 3000,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const first = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'idem-key-0001')
      .send({ eventId: event.id, quantity: 3 })
      .expect(201);

    // Retry with identical key & payload returns same booking without deducting extra seats
    const replay = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'idem-key-0001')
      .send({ eventId: event.id, quantity: 3 })
      .expect(201);

    expect(replay.body.id).toBe(first.body.id);
    expect(replay.body.bookingCode).toBe(first.body.bookingCode);
    expect(first.body).not.toHaveProperty('idempotencyKey');
    expect(first.body).not.toHaveProperty('requestHash');
    expect(replay.body).not.toHaveProperty('idempotencyKey');
    expect(replay.body).not.toHaveProperty('requestHash');

    const myBookings = await request(app.getHttpServer())
      .get('/api/v1/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(myBookings.body.items[0]).not.toHaveProperty('idempotencyKey');
    expect(myBookings.body.items[0]).not.toHaveProperty('requestHash');

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/bookings/${first.body.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(detail.body).not.toHaveProperty('idempotencyKey');
    expect(detail.body).not.toHaveProperty('requestHash');

    const afterReplay = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(afterReplay.bookedSeats).toBe(3);

    // Same key with different quantity must fail 409
    const mismatch = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'idem-key-0001')
      .send({ eventId: event.id, quantity: 4 })
      .expect(409);

    expect(mismatch.body.code).toBe('IDEMPOTENCY_KEY_MISMATCH');

    // Different user using the same key string succeeds independently
    const bobBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${bobToken}`)
      .set('Idempotency-Key', 'idem-key-0001')
      .send({ eventId: event.id, quantity: 2 })
      .expect(201);

    expect(bobBooking.body.id).not.toBe(first.body.id);
    const afterBob = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(afterBob.bookedSeats).toBe(5);
  });

  it('handles concurrent parallel duplicate requests with identical Idempotency-Key safely', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'IDEM-02',
        title: 'Concurrent Idempotency Event',
        description: 'Parallel duplicate requests must produce one booking',
        venue: 'Hall 2',
        city: 'Mumbai',
        category: EventCategory.CONFERENCE,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 4500,
        currency: 'USD',
        totalSeats: 5,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app.getHttpServer())
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${aliceToken}`)
          .set('Idempotency-Key', 'concurrent-idem-key-99')
          .send({ eventId: event.id, quantity: 2 }),
      ),
    );

    expect(responses.every((r) => r.status === 201)).toBe(true);
    const ids = new Set(responses.map((r) => r.body.id as string));
    expect(ids.size).toBe(1);

    const refreshed = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(refreshed.bookedSeats).toBe(2);

    const bookingCount = await prisma.booking.count({
      where: { eventId: event.id, status: BookingStatus.CONFIRMED },
    });
    expect(bookingCount).toBe(1);
  });

  it('rolls back failed sold-out attempt without poisoning idempotency key for retry after seats added', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'IDEM-03',
        title: 'Sold Out Then Expanded',
        description: 'Retry after admin adds seats',
        venue: 'Hall 3',
        city: 'Delhi',
        category: EventCategory.WORKSHOP,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 1,
        bookedSeats: 1,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'retry-after-soldout-1')
      .send({ eventId: event.id, quantity: 2 })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/events/${event.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 5 })
      .expect(200);

    const retried = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'retry-after-soldout-1')
      .send({ eventId: event.id, quantity: 2 })
      .expect(201);

    expect(retried.body.quantity).toBe(2);
    const refreshed = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(refreshed.bookedSeats).toBe(3);
  });

  it('rejects missing or invalid Idempotency-Key with 400 Bad Request', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'IDEM-04',
        title: 'Header Validation Event',
        description: 'Requires valid Idempotency-Key',
        venue: 'Hall 4',
        city: 'Pune',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1500,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const missing = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ eventId: event.id, quantity: 1 })
      .expect(400);
    expect(missing.body.code).toBe('MISSING_IDEMPOTENCY_KEY');

    const invalid = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'bad')
      .send({ eventId: event.id, quantity: 1 })
      .expect(400);
    expect(invalid.body.code).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('replays committed booking when exact remaining seats (2) are requested concurrently with identical Idempotency-Key', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'IDEM-05',
        title: 'Exact Capacity Idempotency Race',
        description: 'Loser waiting for event lock must replay committed idempotent booking instead of INSUFFICIENT_SEATS',
        venue: 'Hall 5',
        city: 'Bengaluru',
        category: EventCategory.WORKSHOP,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 2500,
        currency: 'USD',
        totalSeats: 2,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app.getHttpServer())
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${aliceToken}`)
          .set('Idempotency-Key', 'exact-cap-race-key-01')
          .send({ eventId: event.id, quantity: 2 }),
      ),
    );

    expect(responses.every((r) => r.status === 201)).toBe(true);
    const ids = new Set(responses.map((r) => r.body.id as string));
    expect(ids.size).toBe(1);

    const refreshed = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(refreshed.bookedSeats).toBe(2);

    const bookingCount = await prisma.booking.count({
      where: { eventId: event.id, status: BookingStatus.CONFIRMED },
    });
    expect(bookingCount).toBe(1);
  });
});
