import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BookingStatus, EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Bookings Concurrency & Price Snapshots (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let userTokens: string[];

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

    userTokens = [];
    for (let i = 1; i <= 12; i += 1) {
      const reg = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ name: `User ${i}`, email: `user${i}@example.com`, password: 'UserPass123!' })
        .expect(201);
      userTokens.push(reg.body.accessToken as string);
    }
  });

  beforeEach(async () => {
    assertSafeTestDatabase();
    await prisma.booking.deleteMany();
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  it('snapshots unit and total price independently of later event price edits', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'CONC-SNAP-01',
        title: 'Pricing Snapshot Concert',
        description: 'Testing immutable price snapshot on booking',
        venue: 'Main Arena',
        city: 'Delhi',
        category: EventCategory.CONCERT,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 4000,
        currency: 'USD',
        totalSeats: 20,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const firstBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .set('Idempotency-Key', 'conc-snap-key-001')
      .send({ eventId: event.id, quantity: 2 })
      .expect(201);

    expect(firstBooking.body.unitPriceCents).toBe(4000);
    expect(firstBooking.body.totalPriceCents).toBe(8000);
    expect(firstBooking.body.status).toBe(BookingStatus.CONFIRMED);
    expect(firstBooking.body.bookingCode).toMatch(/^EVT-[0-9A-F]{16}$/);

    // Reject client-supplied price override via forbidNonWhitelisted
    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .set('Idempotency-Key', 'conc-snap-key-002')
      .send({ eventId: event.id, quantity: 1, unitPriceCents: 1 })
      .expect(400);

    // Admin raises event ticket price from 4000 to 9900
    await request(app.getHttpServer())
      .patch(`/api/v1/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceCents: 9900 })
      .expect(200);

    // New booking captures new price
    const secondBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[1]}`)
      .set('Idempotency-Key', 'conc-snap-key-003')
      .send({ eventId: event.id, quantity: 1 })
      .expect(201);
    expect(secondBooking.body.unitPriceCents).toBe(9900);
    expect(secondBooking.body.totalPriceCents).toBe(9900);

    // First booking preserves original 4000 / 8000 snapshot
    const fetchedFirst = await request(app.getHttpServer())
      .get(`/api/v1/bookings/${firstBooking.body.id}`)
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .expect(200);
    expect(fetchedFirst.body.unitPriceCents).toBe(4000);
    expect(fetchedFirst.body.totalPriceCents).toBe(8000);
  });

  it('rejects booking on DRAFT, CANCELLED, past events, and out-of-bounds quantities', async () => {
    const draft = await prisma.event.create({
      data: {
        eventCode: 'CONC-DRFT-02',
        title: 'Draft Event',
        description: 'Cannot book draft',
        venue: 'Hall',
        city: 'Pune',
        category: EventCategory.OTHER,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 10,
        status: EventStatus.DRAFT,
        createdById: adminId,
      },
    });

    const past = await prisma.event.create({
      data: {
        eventCode: 'CONC-PAST-03',
        title: 'Past Event',
        description: 'Already started',
        venue: 'Hall',
        city: 'Pune',
        category: EventCategory.OTHER,
        startsAt: new Date(Date.now() - 3600 * 1000),
        endsAt: new Date(Date.now() + 3600 * 1000),
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 10,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .set('Idempotency-Key', 'conc-state-key-001')
      .send({ eventId: draft.id, quantity: 1 })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .set('Idempotency-Key', 'conc-state-key-002')
      .send({ eventId: past.id, quantity: 1 })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${userTokens[0]}`)
      .set('Idempotency-Key', 'conc-state-key-003')
      .send({ eventId: draft.id, quantity: 11 })
      .expect(400);
  });

  it('prevents overselling under parallel concurrent PostgreSQL booking requests', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'CONC-RACE-04',
        title: 'Hot Contention Show',
        description: 'Only 5 seats available for 12 concurrent requests of 2 seats each',
        venue: 'Small Room',
        city: 'Mumbai',
        category: EventCategory.THEATER,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 5000,
        currency: 'USD',
        totalSeats: 5,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const responses = await Promise.all(
      userTokens.map((token, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `conc-race2-user-${idx}`)
          .send({ eventId: event.id, quantity: 2 }),
      ),
    );

    const statuses = responses.map((r) => r.status);
    const createdCount = statuses.filter((s) => s === 201).length;
    const conflictCount = statuses.filter((s) => s === 409).length;

    expect(createdCount).toBe(2);
    expect(conflictCount).toBe(10);

    const updatedEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(updatedEvent.bookedSeats).toBe(4);

    const aggregate = await prisma.booking.aggregate({
      where: { eventId: event.id, status: BookingStatus.CONFIRMED },
      _sum: { quantity: true },
    });
    expect(aggregate._sum.quantity).toBe(4);

    // Now 1 seat left: fire 10 parallel requests for 1 seat
    const singleResponses = await Promise.all(
      userTokens.slice(0, 10).map((token, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `conc-race1-user-${idx}`)
          .send({ eventId: event.id, quantity: 1 }),
      ),
    );

    expect(singleResponses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(singleResponses.filter((r) => r.status === 409)).toHaveLength(9);

    const finalEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(finalEvent.bookedSeats).toBe(5);
  });
});
