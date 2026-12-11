import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('PostgreSQL CHECK Constraints (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminId: string;
  let userId: string;

  beforeAll(async () => {
    assertSafeTestDatabase();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = moduleRef.get(PrismaService);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);

    const admin = await prisma.user.create({
      data: {
        email: 'db-admin@example.com',
        name: 'DB Admin',
        passwordHash: await argon2.hash('AdminPass123!'),
        role: Role.ADMIN,
      },
    });
    adminId = admin.id;

    const user = await prisma.user.create({
      data: {
        email: 'db-user@example.com',
        name: 'DB User',
        passwordHash: await argon2.hash('UserPass123!'),
        role: Role.USER,
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects invalid event capacity, booked_seats bounds, negative prices, and reversed dates at PostgreSQL level', async () => {
    const eventId = randomUUID();
    const start = new Date(Date.now() + 7 * 86400 * 1000);
    const end = new Date(Date.now() + 8 * 86400 * 1000);

    // total_seats < 1
    await expect(
      prisma.$executeRaw`
        INSERT INTO events (id, event_code, title, description, venue, city, category, starts_at, ends_at, price_cents, currency, total_seats, booked_seats, status, created_by_id, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'DBC-01', 'Bad Seats', 'Invalid seats', 'V', 'C', 'OTHER', ${start}, ${end}, 1000, 'USD', 0, 0, 'PUBLISHED', ${adminId}::uuid, NOW(), NOW())
      `,
    ).rejects.toThrow(/events_total_seats_positive/);

    // price_cents < 0
    await expect(
      prisma.$executeRaw`
        INSERT INTO events (id, event_code, title, description, venue, city, category, starts_at, ends_at, price_cents, currency, total_seats, booked_seats, status, created_by_id, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'DBC-02', 'Neg Price', 'Invalid price', 'V', 'C', 'OTHER', ${start}, ${end}, -1, 'USD', 10, 0, 'PUBLISHED', ${adminId}::uuid, NOW(), NOW())
      `,
    ).rejects.toThrow(/events_price_non_negative/);

    // ends_at <= starts_at
    await expect(
      prisma.$executeRaw`
        INSERT INTO events (id, event_code, title, description, venue, city, category, starts_at, ends_at, price_cents, currency, total_seats, booked_seats, status, created_by_id, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'DBC-03', 'Bad Dates', 'Invalid dates', 'V', 'C', 'OTHER', ${end}, ${start}, 1000, 'USD', 10, 0, 'PUBLISHED', ${adminId}::uuid, NOW(), NOW())
      `,
    ).rejects.toThrow(/events_valid_dates/);

    // Insert valid event, then violate booked_seats > total_seats and booked_seats < 0
    await prisma.$executeRaw`
      INSERT INTO events (id, event_code, title, description, venue, city, category, starts_at, ends_at, price_cents, currency, total_seats, booked_seats, status, created_by_id, created_at, updated_at)
      VALUES (${eventId}::uuid, 'DBC-04', 'Valid Event', 'Valid bounds', 'V', 'C', 'OTHER', ${start}, ${end}, 1000, 'USD', 5, 0, 'PUBLISHED', ${adminId}::uuid, NOW(), NOW())
    `;

    await expect(
      prisma.$executeRaw`UPDATE events SET booked_seats = 6 WHERE id = ${eventId}::uuid`,
    ).rejects.toThrow(/events_booked_seats_bounds/);

    await expect(
      prisma.$executeRaw`UPDATE events SET booked_seats = -1 WHERE id = ${eventId}::uuid`,
    ).rejects.toThrow(/events_booked_seats_bounds/);
  });

  it('rejects invalid booking quantity and mismatched total_price_cents at PostgreSQL level', async () => {
    const start = new Date(Date.now() + 7 * 86400 * 1000);
    const end = new Date(Date.now() + 8 * 86400 * 1000);
    const event = await prisma.event.create({
      data: {
        eventCode: 'DBC-BK-01',
        title: 'Constraint Event',
        description: 'Testing booking table CHECK constraints',
        venue: 'Hall',
        city: 'Pune',
        category: 'CONCERT',
        startsAt: start,
        endsAt: end,
        priceCents: 2500,
        currency: 'USD',
        totalSeats: 10,
        createdById: adminId,
      },
    });

    await expect(
      prisma.$executeRaw`
        INSERT INTO bookings (id, booking_code, user_id, event_id, quantity, unit_price_cents, total_price_cents, currency, status, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'EVT-DB000001', ${userId}::uuid, ${event.id}::uuid, 0, 2500, 0, 'USD', 'CONFIRMED', NOW(), NOW())
      `,
    ).rejects.toThrow(/bookings_quantity_positive/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO bookings (id, booking_code, user_id, event_id, quantity, unit_price_cents, total_price_cents, currency, status, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'EVT-DB000002', ${userId}::uuid, ${event.id}::uuid, 2, 2500, 100, 'USD', 'CONFIRMED', NOW(), NOW())
      `,
    ).rejects.toThrow(/bookings_total_matches_unit_qty/);

    // idempotency_key and request_hash must either both be NULL or both non-NULL
    await expect(
      prisma.$executeRaw`
        INSERT INTO bookings (id, booking_code, user_id, event_id, quantity, unit_price_cents, total_price_cents, currency, idempotency_key, request_hash, status, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'EVT-DB000003', ${userId}::uuid, ${event.id}::uuid, 1, 2500, 2500, 'USD', 'orphan-key-01', NULL, 'CONFIRMED', NOW(), NOW())
      `,
    ).rejects.toThrow(/bookings_idempotency_pair/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO bookings (id, booking_code, user_id, event_id, quantity, unit_price_cents, total_price_cents, currency, idempotency_key, request_hash, status, created_at, updated_at)
        VALUES (${randomUUID()}::uuid, 'EVT-DB000004', ${userId}::uuid, ${event.id}::uuid, 1, 2500, 2500, 'USD', NULL, 'orphan-hash-01', 'CONFIRMED', NOW(), NOW())
      `,
    ).rejects.toThrow(/bookings_idempotency_pair/);
  });
});
