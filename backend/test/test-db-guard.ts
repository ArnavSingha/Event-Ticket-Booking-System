import { PrismaClient } from '@prisma/client';

const REQUIRED_TEST_DB_NAME = 'event_booking_test';
const DEFAULT_ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DEFAULT_ALLOWED_PORTS = new Set(['5432', '5433']);

export function parseDatabaseTarget(databaseUrl: string | undefined): {
  host: string;
  port: string;
  dbName: string;
} {
  if (!databaseUrl) {
    throw new Error('E2E safety abort: DATABASE_URL is not set.');
  }
  const parsed = new URL(databaseUrl);
  return {
    host: parsed.hostname.toLowerCase(),
    port: parsed.port || '5432',
    dbName: parsed.pathname.replace(/^\//, ''),
  };
}

function getAllowedSet(envKey: string, defaults: ReadonlySet<string>): Set<string> {
  const extra = (process.env[envKey] ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...defaults, ...extra]);
}

export function assertSafeTestDatabase(
  databaseUrl: string | undefined = process.env.DATABASE_URL,
): string {
  const { host, port, dbName } = parseDatabaseTarget(databaseUrl);

  if (dbName === 'event_booking') {
    throw new Error(
      `E2E safety abort: refusing to run destructive E2E tests against development database "${dbName}".`,
    );
  }

  if (dbName !== REQUIRED_TEST_DB_NAME) {
    throw new Error(
      `E2E safety abort: database "${dbName}" rejected; exact database name "${REQUIRED_TEST_DB_NAME}" is required.`,
    );
  }

  const allowedHosts = getAllowedSet('ALLOWED_TEST_DB_HOSTS', DEFAULT_ALLOWED_HOSTS);
  if (!allowedHosts.has(host)) {
    throw new Error(
      `E2E safety abort: unapproved database host "${host}". Configure ALLOWED_TEST_DB_HOSTS for isolated CI/test environments.`,
    );
  }

  const allowedPorts = getAllowedSet('ALLOWED_TEST_DB_PORTS', DEFAULT_ALLOWED_PORTS);
  if (!allowedPorts.has(port)) {
    throw new Error(
      `E2E safety abort: unapproved database port "${port}". Allowed ports: ${[...allowedPorts].join(', ')} (or set ALLOWED_TEST_DB_PORTS).`,
    );
  }

  return dbName;
}

export async function resetTestDatabase(prisma: PrismaClient): Promise<void> {
  assertSafeTestDatabase();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
}
