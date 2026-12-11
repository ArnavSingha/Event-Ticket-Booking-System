import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureApp } from '../src/app.setup';
import * as argon2 from 'argon2';
import { assertSafeTestDatabase, resetTestDatabase } from './test-db-guard';

describe('Auth & Health (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health reports database up', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('registers USER, blocks duplicate email (409), and blocks role injection (400)', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice', email: 'Alice@Example.com', password: 'Password123!' })
      .expect(201);

    expect(reg.body.accessToken).toBeDefined();
    expect(reg.body.user).toEqual({
      id: expect.any(String),
      name: 'Alice',
      email: 'alice@example.com',
      role: 'USER',
    });
    expect(reg.body.user.passwordHash).toBeUndefined();

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice 2', email: 'alice@example.com', password: 'Password123!' })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Hacker', email: 'hacker@example.com', password: 'Password123!', role: 'ADMIN' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: '   ', email: 'spaces@example.com', password: 'Password123!' })
      .expect(400);
  });

  it('handles concurrent duplicate email registrations with 201 and 409 (never 500)', async () => {
    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ name: 'Race 1', email: 'race@example.com', password: 'Password123!' }),
      request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ name: 'Race 2', email: 'RACE@example.com', password: 'Password123!' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('logs in, reads /auth/me, rejects invalid token/credentials identically, and enforces RBAC 403', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob@example.com', password: 'Password123!' })
      .expect(201);

    const wrongPwd = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'WrongPassword!' })
      .expect(401);

    const unknownEmail = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'WrongPassword!' })
      .expect(401);

    expect(wrongPwd.body.message).toBe(unknownEmail.body.message);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'Password123!' })
      .expect(200);

    const token = loginRes.body.accessToken as string;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meRes.body.email).toBe('bob@example.com');
    expect(meRes.body.role).toBe('USER');

    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);

    // USER cannot hit admin-protected probe/event creation
    await request(app.getHttpServer())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Should Be Forbidden' })
      .expect(403);

    // Seeded ADMIN can authenticate with ADMIN role
    const adminHash = await argon2.hash('AdminPass123!');
    await prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: adminHash,
        role: Role.ADMIN,
      },
    });
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    expect(adminLogin.body.user.role).toBe('ADMIN');
  });
});
