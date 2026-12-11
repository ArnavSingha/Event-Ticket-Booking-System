import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BookingStatus, EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Bookings Lifecycle, Ownership & Safe Cancellation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let aliceToken: string;
  let bobToken: string;

  const futureStart = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
  const futureEnd = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000 + 3 * 3600 * 1000);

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

    const aliceReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice', email: 'alice@example.com', password: 'UserPass123!' })
      .expect(201);
    aliceToken = aliceReg.body.accessToken as string;

    const bobReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'UserPass123!' })
      .expect(201);
    bobToken = bobReg.body.accessToken as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('scopes /bookings/me, blocks IDOR read/cancel with 403, and prevents double cancellation', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'LIFE-OWN-01',
        title: 'Ownership Test Show',
        description: 'Testing ownership checks and atomic cancellation',
        venue: 'Studio 1',
        city: 'Bengaluru',
        category: EventCategory.WORKSHOP,
        startsAt: futureStart,
        endsAt: futureEnd,
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const aliceBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'lifecycle-alice-1')
      .send({ eventId: event.id, quantity: 3 })
      .expect(201);

    const bobBooking = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${bobToken}`)
      .set('Idempotency-Key', 'lifecycle-bob-1')
      .send({ eventId: event.id, quantity: 2 })
      .expect(201);

    // /bookings/me returns only caller's bookings
    const aliceList = await request(app.getHttpServer())
      .get('/api/v1/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(aliceList.body.items).toHaveLength(1);
    expect(aliceList.body.items[0].id).toBe(aliceBooking.body.id);

    // Bob cannot read or cancel Alice's booking (403)
    await request(app.getHttpServer())
      .get(`/api/v1/bookings/${aliceBooking.body.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${aliceBooking.body.id}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    // Concurrent double-cancel by Alice only succeeds once and restores 3 seats once
    const cancelRace = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/bookings/${aliceBooking.body.id}/cancel`)
        .set('Authorization', `Bearer ${aliceToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/bookings/${aliceBooking.body.id}/cancel`)
        .set('Authorization', `Bearer ${aliceToken}`),
    ]);

    const cancelStatuses = cancelRace.map((r) => r.status).sort();
    expect(cancelStatuses).toEqual([200, 409]);

    const afterCancel = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(afterCancel.bookedSeats).toBe(2);

    const aliceRefreshed = await prisma.booking.findUniqueOrThrow({
      where: { id: aliceBooking.body.id },
    });
    expect(aliceRefreshed.status).toBe(BookingStatus.CANCELLED);
    expect(aliceRefreshed.cancelledAt).not.toBeNull();

    // Admin can view Bob's booking (200), but owner-only policy rejects admin cancellation (403)
    await request(app.getHttpServer())
      .get(`/api/v1/bookings/${bobBooking.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bobBooking.body.id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    const midEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(midEvent.bookedSeats).toBe(2);

    const bobCancel = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bobBooking.body.id}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobCancel.body.status).toBe(BookingStatus.CANCELLED);

    const finalEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(finalEvent.bookedSeats).toBe(0);
  });

  it('rejects cancellation after the event has started with 409', async () => {
    const event = await prisma.event.create({
      data: {
        eventCode: 'LIFE-PAST-01',
        title: 'Started Event',
        description: 'Starts in the past',
        venue: 'Arena',
        city: 'Delhi',
        category: EventCategory.SPORTS,
        startsAt: new Date(Date.now() - 60 * 60 * 1000),
        endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
        priceCents: 1500,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 2,
        status: EventStatus.PUBLISHED,
        createdById: adminId,
      },
    });

    const alice = await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } });
    const booking = await prisma.booking.create({
      data: {
        bookingCode: 'EVT-PAST0001',
        userId: alice.id,
        eventId: event.id,
        quantity: 2,
        unitPriceCents: 1500,
        totalPriceCents: 3000,
        currency: 'USD',
      },
    });

    await request(app.getHttpServer())
      .post(`/api/v1/bookings/${booking.id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(409);
  });
});
