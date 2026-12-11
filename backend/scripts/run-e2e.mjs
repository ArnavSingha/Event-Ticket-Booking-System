import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function readDotEnvVar(name) {
  const envPath = path.resolve(import.meta.dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== name) continue;
    return trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return undefined;
}

const DEFAULT_ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const DEFAULT_ALLOWED_PORTS = new Set(['5432', '5433']);

const testDbUrl = process.env.TEST_DATABASE_URL || readDotEnvVar('TEST_DATABASE_URL');
if (!testDbUrl) {
  console.error(
    'E2E safety abort: TEST_DATABASE_URL is not set in environment or backend/.env (must point to event_booking_test).',
  );
  process.exit(1);
}

const parsed = new URL(testDbUrl);
const dbName = parsed.pathname.replace(/^\//, '');
const host = parsed.hostname.toLowerCase();
const port = parsed.port || '5432';

const extraHosts = (process.env.ALLOWED_TEST_DB_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);
const allowedHosts = new Set([...DEFAULT_ALLOWED_HOSTS, ...extraHosts]);

const extraPorts = (process.env.ALLOWED_TEST_DB_PORTS ?? '')
  .split(',')
  .map((p) => p.trim())
  .filter(Boolean);
const allowedPorts = new Set([...DEFAULT_ALLOWED_PORTS, ...extraPorts]);

if (dbName !== 'event_booking_test' || !allowedHosts.has(host) || !allowedPorts.has(port)) {
  console.error(
    `E2E safety abort: refusing to run E2E suite against host="${host}" port="${port}" db="${dbName}".`,
  );
  process.exit(1);
}

const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: testDbUrl,
  TEST_DATABASE_URL: testDbUrl,
  JWT_SECRET:
    process.env.JWT_SECRET || 'e2e-test-jwt-secret-minimum-32-characters-long',
};

const prismaBin = require.resolve('prisma/build/index.js');
const jestBin = require.resolve('jest/bin/jest');

const migrateResult = spawnSync(process.execPath, [prismaBin, 'migrate', 'deploy'], {
  stdio: 'inherit',
  env,
  shell: false,
});
if (migrateResult.status !== 0) {
  process.exit(migrateResult.status ?? 1);
}

const jestArgs = [jestBin, '--config', './test/jest-e2e.json', '--runInBand', ...process.argv.slice(2)];
const jestResult = spawnSync(process.execPath, jestArgs, {
  stdio: 'inherit',
  env,
  shell: false,
});
process.exit(jestResult.status ?? 1);
