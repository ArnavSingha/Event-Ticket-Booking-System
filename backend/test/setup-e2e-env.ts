import * as fs from 'node:fs';
import * as path from 'node:path';
import { assertSafeTestDatabase } from './test-db-guard';

function readDotEnvVar(name: string): string | undefined {
  const envPath = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== name) continue;
    return trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
  }
  return undefined;
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || readDotEnvVar('TEST_DATABASE_URL');
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'e2e-test-jwt-secret-minimum-32-characters-long';

assertSafeTestDatabase(process.env.DATABASE_URL);
