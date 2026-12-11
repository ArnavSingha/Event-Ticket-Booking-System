import { ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';

const DISALLOWED_PLACEHOLDERS = new Set([
  'replace-with-a-strong-random-secret-minimum-32-characters',
  'changeme',
  'secret',
]);

const JWT_DURATION_REGEX = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)$/i;

export function resolveValidatedJwtSecret(configService: ConfigService): string {
  const secret = configService.getOrThrow<string>('JWT_SECRET').trim();
  if (secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }
  if (DISALLOWED_PLACEHOLDERS.has(secret.toLowerCase())) {
    throw new Error('JWT_SECRET must not be a placeholder value');
  }
  return secret;
}

export function resolveValidatedJwtExpiresIn(
  configService: ConfigService,
): StringValue | number {
  const raw = configService.get<string>('JWT_EXPIRES_IN');
  if (raw === undefined) {
    return '1h';
  }

  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      return seconds;
    }
    throw new Error('JWT_EXPIRES_IN must be a positive duration (e.g. 1h, 30m, or positive seconds)');
  }

  const match = JWT_DURATION_REGEX.exec(trimmed);
  if (!match || Number(match[1]) <= 0) {
    throw new Error(
      'JWT_EXPIRES_IN must be a positive duration string (e.g. 15m, 1h, 7d) or positive integer seconds',
    );
  }

  return trimmed as StringValue;
}
