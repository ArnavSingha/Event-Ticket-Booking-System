import { EventCategory, EventStatus, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const DEMO_FALLBACK_ADMIN_PASS = 'AdminPass123!';
const DEMO_FALLBACK_USER_PASS = 'UserPass123!';

export interface SeedCredentials {
  adminEmail: string;
  adminPassword: string;
  userEmail: string;
  userPassword: string;
}

export interface SeedTransactionClient {
  user: {
    findUnique(args: {
      where: { email: string };
      select: { id: true; role: true };
    }): Promise<{ id: string; role: Role } | null>;
    upsert(args: {
      where: { email: string };
      update: { name: string; passwordHash: string; role: Role };
      create: { email: string; name: string; passwordHash: string; role: Role };
    }): Promise<{ id: string }>;
  };
  event: {
    upsert(args: {
      where: { id: string };
      update: Record<string, never>;
      create: {
        id: string;
        eventCode: string;
        title: string;
        description: string;
        venue: string;
        city: string;
        category: EventCategory;
        startsAt: Date;
        endsAt: Date;
        priceCents: number;
        currency: string;
        totalSeats: number;
        bookedSeats: number;
        status: EventStatus;
        createdById: string;
      };
    }): Promise<unknown>;
  };
}

export interface SeedPrismaClient {
  $transaction<T>(fn: (tx: SeedTransactionClient) => Promise<T>): Promise<T>;
}

export function resolveSeedCredentials(env: NodeJS.ProcessEnv = process.env): SeedCredentials {
  const nodeEnv = (env.NODE_ENV ?? '').trim().toLowerCase();
  const isExplicitDevDemoAllowed =
    nodeEnv === 'development' && (env.ALLOW_DEMO_SEED ?? '').trim().toLowerCase() === 'true';

  const adminEmail = (env.SEED_ADMIN_EMAIL || 'admin@stagepass.dev').trim().toLowerCase();
  const userEmail = (env.SEED_USER_EMAIL || 'user@stagepass.dev').trim().toLowerCase();

  if (adminEmail === userEmail) {
    throw new Error(
      'Refusing to seed when SEED_ADMIN_EMAIL and SEED_USER_EMAIL resolve to the same account.',
    );
  }

  const envAdminPass = env.SEED_ADMIN_PASSWORD?.trim();
  const envUserPass = env.SEED_USER_PASSWORD?.trim();

  if (isExplicitDevDemoAllowed && !envAdminPass && !envUserPass) {
    return {
      adminEmail,
      adminPassword: DEMO_FALLBACK_ADMIN_PASS,
      userEmail,
      userPassword: DEMO_FALLBACK_USER_PASS,
    };
  }

  if (!envAdminPass || !envUserPass) {
    throw new Error(
      'Refusing to run seed without explicit SEED_ADMIN_PASSWORD and SEED_USER_PASSWORD (demo fallback is disabled unless NODE_ENV=development and ALLOW_DEMO_SEED=true).',
    );
  }

  if (
    envAdminPass === DEMO_FALLBACK_ADMIN_PASS ||
    envUserPass === DEMO_FALLBACK_USER_PASS ||
    envAdminPass === DEMO_FALLBACK_USER_PASS ||
    envUserPass === DEMO_FALLBACK_ADMIN_PASS ||
    envAdminPass.length < 12 ||
    envUserPass.length < 12
  ) {
    throw new Error(
      'Refusing known demo or weak (<12 chars) explicit seed credentials.',
    );
  }

  return {
    adminEmail,
    adminPassword: envAdminPass,
    userEmail,
    userPassword: envUserPass,
  };
}

export const SEEDED_EVENTS = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    eventCode: 'ARCH-2027',
    title: 'Systems Architecture Summit 2027',
    description:
      'Two days of deep technical talks on distributed transactions, PostgreSQL internals, and resilient API design.',
    venue: 'Grand Civic Hall',
    city: 'Bengaluru',
    category: EventCategory.CONFERENCE,
    daysFromNow: 14,
    durationHours: 24,
    priceCents: 4900,
    totalSeats: 120,
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    eventCode: 'SYNTH-2027',
    title: 'Midnight Indie Synth Live',
    description:
      'An intimate late-evening electronic and ambient concert featuring live modular synthesizers.',
    venue: 'Echo Box Auditorium',
    city: 'Mumbai',
    category: EventCategory.CONCERT,
    daysFromNow: 7,
    durationHours: 3,
    priceCents: 2500,
    totalSeats: 80,
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    eventCode: 'TDD-2027',
    title: 'Hands-On TypeScript & TDD Workshop',
    description:
      'Practical red-green-refactor dojo building transactional backend services with real databases.',
    venue: 'Foundry Lab 4',
    city: 'Pune',
    category: EventCategory.WORKSHOP,
    daysFromNow: 21,
    durationHours: 6,
    priceCents: 3500,
    totalSeats: 30,
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    eventCode: 'DERBY-2027',
    title: 'City Premier Derby Match',
    description:
      'Evening floodlit championship match at the main stadium with full supporter stands.',
    venue: 'Metro Arena',
    city: 'Delhi',
    category: EventCategory.SPORTS,
    daysFromNow: 10,
    durationHours: 3,
    priceCents: 1800,
    totalSeats: 250,
  },
] as const;

export async function runSeed(
  prisma: SeedPrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SeedCredentials> {
  const creds = resolveSeedCredentials(env);
  const adminPasswordHash = await argon2.hash(creds.adminPassword, { type: argon2.argon2id });
  const userPasswordHash = await argon2.hash(creds.userPassword, { type: argon2.argon2id });

  await prisma.$transaction(async (tx) => {
    // Preflight both bootstrap accounts atomically before mutating either account.
    const [existingAdmin, existingAttendee] = await Promise.all([
      tx.user.findUnique({
        where: { email: creds.adminEmail },
        select: { id: true, role: true },
      }),
      tx.user.findUnique({
        where: { email: creds.userEmail },
        select: { id: true, role: true },
      }),
    ]);

    if (existingAttendee?.role === Role.ADMIN) {
      throw new Error(
        `Refusing to demote existing ADMIN account (${creds.userEmail}) via attendee seed.`,
      );
    }

    // Converge existing non-admin account on SEED_ADMIN_EMAIL to ADMIN cleanly inside transaction.
    void existingAdmin;
    const admin = await tx.user.upsert({
      where: { email: creds.adminEmail },
      update: {
        name: 'StagePass Admin',
        passwordHash: adminPasswordHash,
        role: Role.ADMIN,
      },
      create: {
        email: creds.adminEmail,
        name: 'StagePass Admin',
        passwordHash: adminPasswordHash,
        role: Role.ADMIN,
      },
    });

    await tx.user.upsert({
      where: { email: creds.userEmail },
      update: {
        name: 'Maya Patel',
        passwordHash: userPasswordHash,
        role: Role.USER,
      },
      create: {
        email: creds.userEmail,
        name: 'Maya Patel',
        passwordHash: userPasswordHash,
        role: Role.USER,
      },
    });

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    for (const item of SEEDED_EVENTS) {
      const startsAt = new Date(now + item.daysFromNow * dayMs);
      const endsAt = new Date(startsAt.getTime() + item.durationHours * 60 * 60 * 1000);

      await tx.event.upsert({
        where: { id: item.id },
        update: {},
        create: {
          id: item.id,
          eventCode: item.eventCode,
          title: item.title,
          description: item.description,
          venue: item.venue,
          city: item.city,
          category: item.category,
          startsAt,
          endsAt,
          priceCents: item.priceCents,
          currency: 'USD',
          totalSeats: item.totalSeats,
          bookedSeats: 0,
          status: EventStatus.PUBLISHED,
          createdById: admin.id,
        },
      });
    }
  });

  return creds;
}
