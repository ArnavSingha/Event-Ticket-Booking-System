import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Events Query, Search, Filter & Pagination (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let userToken: string;
  let draftEventId: string;
  let cancelledEventId: string;
  let soldOutEventId: string;
  let baseMs: number;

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
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken as string;

    const userReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Viewer', email: 'viewer@example.com', password: 'UserPass123!' })
      .expect(201);
    userToken = userReg.body.accessToken as string;

    const dayMs = 24 * 60 * 60 * 1000;
    const base = Date.now();
    baseMs = base;

    await prisma.event.create({
      data: {
        eventCode: 'QRY-ROCK-01',
        title: 'Indie Rock Live',
        description: 'Guitars at the amphitheater',
        venue: 'Skyline Stage',
        city: 'Mumbai',
        category: EventCategory.CONCERT,
        startsAt: new Date(base + 5 * dayMs),
        endsAt: new Date(base + 5 * dayMs + 3 * 3600 * 1000),
        priceCents: 2000,
        currency: 'USD',
        totalSeats: 50,
        bookedSeats: 10,
        status: EventStatus.PUBLISHED,
        createdById: admin.id,
      },
    });

    await prisma.event.create({
      data: {
        eventCode: 'QRY-CONF-02',
        title: 'Distributed Systems Conf',
        description: 'Deep dive into PostgreSQL locking',
        venue: 'Tech Center',
        city: 'Bengaluru',
        category: EventCategory.CONFERENCE,
        startsAt: new Date(base + 10 * dayMs),
        endsAt: new Date(base + 11 * dayMs),
        priceCents: 8000,
        currency: 'USD',
        totalSeats: 100,
        bookedSeats: 0,
        status: EventStatus.PUBLISHED,
        createdById: admin.id,
      },
    });

    const soldOut = await prisma.event.create({
      data: {
        eventCode: 'QRY-JAZZ-03',
        title: 'Sold Out Jazz Evening',
        description: 'Intimate acoustic show',
        venue: 'Velvet Club',
        city: 'Mumbai',
        category: EventCategory.CONCERT,
        startsAt: new Date(base + 15 * dayMs),
        endsAt: new Date(base + 15 * dayMs + 2 * 3600 * 1000),
        priceCents: 3500,
        currency: 'USD',
        totalSeats: 10,
        bookedSeats: 10,
        status: EventStatus.PUBLISHED,
        createdById: admin.id,
      },
    });
    soldOutEventId = soldOut.id;

    const draft = await prisma.event.create({
      data: {
        eventCode: 'QRY-DRFT-04',
        title: 'Secret Draft Event',
        description: 'Not published yet',
        venue: 'Hidden Room',
        city: 'Pune',
        category: EventCategory.WORKSHOP,
        startsAt: new Date(base + 20 * dayMs),
        endsAt: new Date(base + 20 * dayMs + 3 * 3600 * 1000),
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 20,
        bookedSeats: 0,
        status: EventStatus.DRAFT,
        createdById: admin.id,
      },
    });
    draftEventId = draft.id;

    const cancelled = await prisma.event.create({
      data: {
        eventCode: 'QRY-CANC-05',
        title: 'Cancelled Gala',
        description: 'Called off due to weather',
        venue: 'Open Park',
        city: 'Delhi',
        category: EventCategory.THEATER,
        startsAt: new Date(base + 25 * dayMs),
        endsAt: new Date(base + 25 * dayMs + 3 * 3600 * 1000),
        priceCents: 4500,
        currency: 'USD',
        totalSeats: 40,
        bookedSeats: 0,
        status: EventStatus.CANCELLED,
        createdById: admin.id,
      },
    });
    cancelledEventId = cancelled.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists only PUBLISHED events publicly, blocks non-admin status filter, and paginates deterministically', async () => {
    const page1 = await request(app.getHttpServer())
      .get('/api/v1/events?page=1&limit=2')
      .expect(200);
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(page1.body.items).toHaveLength(2);

    const page2 = await request(app.getHttpServer())
      .get('/api/v1/events?page=2&limit=2')
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    const ids = [...page1.body.items, ...page2.body.items].map((e: { id: string }) => e.id);
    expect(new Set(ids).size).toBe(3);

    // Non-admin requesting DRAFT gets 403
    await request(app.getHttpServer())
      .get('/api/v1/events?status=DRAFT')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    // Admin requesting DRAFT sees it
    const adminDrafts = await request(app.getHttpServer())
      .get('/api/v1/events?status=DRAFT')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminDrafts.body.items).toHaveLength(1);
    expect(adminDrafts.body.items[0].id).toBe(draftEventId);
  });

  it('searches across text fields and filters by date range, price range, sorting, and inStockOnly', async () => {
    const searchDesc = await request(app.getHttpServer())
      .get('/api/v1/events?search=postgresql')
      .expect(200);
    expect(searchDesc.body.items).toHaveLength(1);
    expect(searchDesc.body.items[0].title).toBe('Distributed Systems Conf');

    const searchVenue = await request(app.getHttpServer())
      .get('/api/v1/events?search=Velvet')
      .expect(200);
    expect(searchVenue.body.items).toHaveLength(1);
    expect(searchVenue.body.items[0].id).toBe(soldOutEventId);

    const dayMs = 24 * 60 * 60 * 1000;
    const fromDate = new Date(baseMs + 7 * dayMs).toISOString();
    const toDate = new Date(baseMs + 12 * dayMs).toISOString();
    const dateRange = await request(app.getHttpServer())
      .get(`/api/v1/events?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`)
      .expect(200);
    expect(dateRange.body.items).toHaveLength(1);
    expect(dateRange.body.items[0].title).toBe('Distributed Systems Conf');

    // Price filters require explicit currency so nominal cents are not compared across USD/INR/EUR/GBP
    const missingCurrencyRes = await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=3000')
      .expect(400);
    expect(missingCurrencyRes.body.code).toBe('CURRENCY_REQUIRED_FOR_PRICE_FILTER');

    // Boundary and invalid max limit checks for minPriceCents and maxPriceCents
    await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=100000000&maxPriceCents=100000000&currency=USD')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=100000001&currency=USD')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/events?maxPriceCents=2147483648&currency=USD')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=-1&currency=USD')
      .expect(400);

    const minPriceSorted = await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=3000&currency=USD&sortBy=priceCents&sortOrder=desc')
      .expect(200);
    expect(minPriceSorted.body.items.map((e: { priceCents: number }) => e.priceCents)).toEqual([
      8000, 3500,
    ]);

    const inrFiltered = await request(app.getHttpServer())
      .get('/api/v1/events?minPriceCents=1000&currency=INR')
      .expect(200);
    expect(inrFiltered.body.items).toHaveLength(0);

    const filtered = await request(app.getHttpServer())
      .get('/api/v1/events?category=CONCERT&city=Mumbai&inStockOnly=true&maxPriceCents=3000&currency=USD')
      .expect(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].title).toBe('Indie Rock Live');
    expect(filtered.body.items[0].id).not.toBe(soldOutEventId);

    // Non-admin cannot filter CANCELLED; Admin can
    await request(app.getHttpServer())
      .get('/api/v1/events?status=CANCELLED')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    const adminCancelled = await request(app.getHttpServer())
      .get('/api/v1/events?status=CANCELLED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminCancelled.body.items).toHaveLength(1);
    expect(adminCancelled.body.items[0].id).toBe(cancelledEventId);
  });

  it('hides DRAFT event details from non-admins (404) while exposing PUBLISHED and CANCELLED', async () => {
    await request(app.getHttpServer()).get(`/api/v1/events/${draftEventId}`).expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/events/${draftEventId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(404);

    const adminDetail = await request(app.getHttpServer())
      .get(`/api/v1/events/${draftEventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminDetail.body.id).toBe(draftEventId);

    const cancelledDetail = await request(app.getHttpServer())
      .get(`/api/v1/events/${cancelledEventId}`)
      .expect(200);
    expect(cancelledDetail.body.status).toBe(EventStatus.CANCELLED);
  });

  it('excludes past PUBLISHED events from public Upcoming listing and handles date-only toDate & offsets', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    const pastStart = new Date(Date.now() - 48 * 3600 * 1000);
    const pastEnd = new Date(Date.now() - 45 * 3600 * 1000);
    const pastPublished = await prisma.event.create({
      data: {
        eventCode: 'QRY-PAST-06',
        title: 'Past Published Event',
        description: 'Already finished yesterday',
        venue: 'Old Hall',
        city: 'Mumbai',
        category: EventCategory.OTHER,
        startsAt: pastStart,
        endsAt: pastEnd,
        priceCents: 1000,
        currency: 'USD',
        totalSeats: 20,
        status: EventStatus.PUBLISHED,
        createdById: admin.id,
      },
    });

    // Event at 18:00 UTC on target date (should be included by date-only toDate=YYYY-MM-DD)
    const targetDayDate = new Date(baseMs + 30 * 24 * 60 * 60 * 1000);
    const yyyyMmDd = targetDayDate.toISOString().slice(0, 10);
    const eveningStart = new Date(`${yyyyMmDd}T18:00:00.000Z`);
    const eveningEnd = new Date(`${yyyyMmDd}T21:00:00.000Z`);
    const eveningEvent = await prisma.event.create({
      data: {
        eventCode: 'QRY-EVEN-07',
        title: 'Evening Inclusive Boundary Event',
        description: 'Starts at 18:00 UTC on boundary calendar date',
        venue: 'Sunset Theater',
        city: 'Pune',
        category: EventCategory.THEATER,
        startsAt: eveningStart,
        endsAt: eveningEnd,
        priceCents: 2200,
        currency: 'USD',
        totalSeats: 50,
        status: EventStatus.PUBLISHED,
        createdById: admin.id,
      },
    });

    const upcoming = await request(app.getHttpServer()).get('/api/v1/events').expect(200);
    const upcomingIds = upcoming.body.items.map((e: { id: string }) => e.id);
    expect(upcomingIds).not.toContain(pastPublished.id);

    // Non-admin cannot pass includePast=true
    const denied = await request(app.getHttpServer())
      .get('/api/v1/events?includePast=true')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);
    expect(denied.body.code).toBe('NON_ADMIN_PAST_FILTER');

    // Admin can pass includePast=true
    const adminAll = await request(app.getHttpServer())
      .get('/api/v1/events?includePast=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminAll.body.items.map((e: { id: string }) => e.id)).toContain(pastPublished.id);

    // Inclusive date-only toDate includes 18:00 UTC event
    const inclusive = await request(app.getHttpServer())
      .get(`/api/v1/events?fromDate=${yyyyMmDd}&toDate=${yyyyMmDd}`)
      .expect(200);
    expect(inclusive.body.items.map((e: { id: string }) => e.id)).toContain(eveningEvent.id);

    // Explicit timezone offset filter (+05:30: 23:30+05:30 == 18:00Z)
    const tzFilter = await request(app.getHttpServer())
      .get(
        `/api/v1/events?fromDate=${encodeURIComponent(`${yyyyMmDd}T23:00:00+05:30`)}&toDate=${encodeURIComponent(`${yyyyMmDd}T23:59:00+05:30`)}`,
      )
      .expect(200);
    expect(tzFilter.body.items.map((e: { id: string }) => e.id)).toContain(eveningEvent.id);
  });
});
