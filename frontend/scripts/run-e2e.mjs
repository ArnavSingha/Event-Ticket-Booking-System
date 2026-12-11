import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { validateExternalPlaywrightTarget } from './e2e-target-guard.mjs';

const require = createRequire(import.meta.url);
const frontendDir = process.cwd();
const backendDir = path.resolve(frontendDir, '..', 'backend');

function readBackendEnvVar(name) {
  const envPath = path.join(backendDir, '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() !== name) continue;
    return trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
  }
  return undefined;
}

const playwrightCli = path.join(
  path.dirname(require.resolve('@playwright/test/package.json')),
  'cli.js',
);
const extraArgs = process.argv.slice(2);

// External stack mode (e.g. ephemeral CI Docker Compose job setting PLAYWRIGHT_BASE_URL explicitly)
if (process.env.PLAYWRIGHT_BASE_URL) {
  const target = validateExternalPlaywrightTarget(process.env.PLAYWRIGHT_BASE_URL, process.env);
  console.warn(
    `[Playwright External Mode] Targeting explicitly authorized disposable environment ${target.url} (skips local event_booking_test setup/reset).`,
  );
  const result = spawnSync(process.execPath, [playwrightCli, 'test', ...extraArgs], {
    cwd: frontendDir,
    stdio: 'inherit',
    shell: false,
  });
  process.exit(result.status ?? 1);
}

// Default isolated local mode: strictly target event_booking_test (never event_booking dev DB)
const testDbUrl = process.env.TEST_DATABASE_URL || readBackendEnvVar('TEST_DATABASE_URL');
if (!testDbUrl) {
  console.error(
    'Playwright E2E abort: TEST_DATABASE_URL is not set in environment or backend/.env (must point to event_booking_test).',
  );
  process.exit(1);
}

const parsed = new URL(testDbUrl);
const dbName = parsed.pathname.replace(/^\//, '');
const host = parsed.hostname.toLowerCase();
const port = parsed.port || '5432';
const allowedHosts = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  ...(process.env.ALLOWED_TEST_DB_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
]);
const allowedPorts = new Set([
  '5432',
  '5433',
  ...(process.env.ALLOWED_TEST_DB_PORTS ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean),
]);

if (dbName !== 'event_booking_test' || !allowedHosts.has(host) || !allowedPorts.has(port)) {
  console.error(
    `Playwright E2E abort: refusing to run against host="${host}" port="${port}" db="${dbName}".`,
  );
  process.exit(1);
}

const backendRequire = createRequire(path.join(backendDir, 'package.json'));
const prismaBin = backendRequire.resolve('prisma/build/index.js');
const { PrismaClient } = backendRequire('@prisma/client');
const viteBin = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');

const isolatedAdminEmail = 'admin@stagepass.dev';
const isolatedAdminPass = 'PwIsolatedAdmin123!';
const isolatedUserEmail = 'user@stagepass.dev';
const isolatedUserPass = 'PwIsolatedUser123!';
const isolatedJwtSecret = 'playwright-isolated-e2e-jwt-secret-minimum-32-chars';

const backendEnv = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: '3002',
  DATABASE_URL: testDbUrl,
  TEST_DATABASE_URL: testDbUrl,
  JWT_SECRET: isolatedJwtSecret,
  CORS_ORIGIN: 'http://127.0.0.1:4173',
  SEED_ADMIN_EMAIL: isolatedAdminEmail,
  SEED_ADMIN_PASSWORD: isolatedAdminPass,
  SEED_USER_EMAIL: isolatedUserEmail,
  SEED_USER_PASSWORD: isolatedUserPass,
};

async function waitForHttpOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killChild(child) {
  if (!child || child.killed) return;
  try {
    child.kill();
  } catch {
    // ignore cleanup errors
  }
}

async function resetTestDb(prisma) {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
}

const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
let backendProc;
let frontendProc;

try {
  // Always rebuild backend + seed artifacts from current TypeScript source to prevent stale-dist false positives.
  const buildRes = spawnSync(
    process.execPath,
    [backendRequire.resolve('@nestjs/cli/bin/nest'), 'build'],
    { cwd: backendDir, stdio: 'inherit', shell: false },
  );
  if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);

  const tsBin = backendRequire.resolve('typescript/bin/tsc');
  const seedBuildRes = spawnSync(process.execPath, [tsBin, '-p', 'tsconfig.seed.json'], {
    cwd: backendDir,
    stdio: 'inherit',
    shell: false,
  });
  if (seedBuildRes.status !== 0) process.exit(seedBuildRes.status ?? 1);

  const migrateRes = spawnSync(process.execPath, [prismaBin, 'migrate', 'deploy'], {
    cwd: backendDir,
    env: backendEnv,
    stdio: 'inherit',
    shell: false,
  });
  if (migrateRes.status !== 0) process.exit(migrateRes.status ?? 1);

  await resetTestDb(prisma);

  const seedRes = spawnSync(process.execPath, [path.join(backendDir, 'dist', 'prisma', 'seed.js')], {
    cwd: backendDir,
    env: backendEnv,
    stdio: 'inherit',
    shell: false,
  });
  if (seedRes.status !== 0) process.exit(seedRes.status ?? 1);

  backendProc = spawn(process.execPath, [path.join(backendDir, 'dist', 'main.js')], {
    cwd: backendDir,
    env: backendEnv,
    stdio: 'inherit',
    shell: false,
  });
  await waitForHttpOk('http://127.0.0.1:3002/api/v1/health');

  frontendProc = spawn(
    process.execPath,
    [viteBin, '--port', '4173', '--strictPort', '--host', '127.0.0.1'],
    {
      cwd: frontendDir,
      env: {
        ...process.env,
        VITE_API_BASE_URL: '/api',
        VITE_DEV_PROXY_TARGET: 'http://127.0.0.1:3002',
      },
      stdio: 'inherit',
      shell: false,
    },
  );
  await waitForHttpOk('http://127.0.0.1:4173/');

  const pwRes = spawnSync(process.execPath, [playwrightCli, 'test', ...extraArgs], {
    cwd: frontendDir,
    env: {
      ...process.env,
      PLAYWRIGHT_BASE_URL: 'http://127.0.0.1:4173',
      E2E_ADMIN_EMAIL: isolatedAdminEmail,
      E2E_ADMIN_PASSWORD: isolatedAdminPass,
    },
    stdio: 'inherit',
    shell: false,
  });

  process.exitCode = pwRes.status ?? 1;
} finally {
  killChild(frontendProc);
  killChild(backendProc);
  await resetTestDb(prisma).catch(() => {});
  await prisma.$disconnect();
}
