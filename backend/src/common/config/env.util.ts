import { isIP } from 'node:net';
import { ConfigService } from '@nestjs/config';

const PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);

export function resolveServerPort(configService: ConfigService): number {
  const raw = configService.get<string>('PORT');
  if (raw === undefined || raw.trim() === '') {
    return 3001;
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid PORT "${raw}": must be an integer between 1 and 65535`);
  }

  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${raw}": must be between 1 and 65535`);
  }
  return port;
}

function isValidCidrOrIp(entry: string): boolean {
  if (!entry.includes('/')) {
    return isIP(entry) !== 0;
  }
  const segments = entry.split('/');
  if (segments.length !== 2) {
    return false;
  }
  const [ipPart, prefixPart] = segments;
  const ipVersion = isIP(ipPart);
  if (ipVersion === 0 || !/^\d+$/.test(prefixPart)) {
    return false;
  }
  const prefix = Number(prefixPart);
  const maxPrefix = ipVersion === 4 ? 32 : 128;
  return Number.isInteger(prefix) && prefix >= 0 && prefix <= maxPrefix;
}

export function resolveTrustProxy(
  configService: ConfigService,
): boolean | number | string | string[] {
  const raw = configService.get<string>('TRUST_PROXY');
  if (raw === undefined || raw.trim() === '' || raw.trim().toLowerCase() === 'false') {
    return false;
  }

  const trimmed = raw.trim();
  if (/^-?\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (!Number.isInteger(hops) || hops < 1) {
      throw new Error(`Invalid TRUST_PROXY "${raw}": hop count must be a positive integer`);
    }
    return hops;
  }

  const rawParts = trimmed.split(',');
  const normalized: string[] = [];

  for (const part of rawParts) {
    const item = part.trim();
    if (!item) {
      throw new Error(`Invalid TRUST_PROXY "${raw}": empty proxy entry`);
    }
    const lower = item.toLowerCase();
    if (PROXY_KEYWORDS.has(lower)) {
      normalized.push(lower);
      continue;
    }
    if (isValidCidrOrIp(item)) {
      normalized.push(item);
      continue;
    }
    throw new Error(
      `Invalid TRUST_PROXY "${raw}": use false, positive hop count, loopback/linklocal/uniquelocal, or valid IPv4/IPv6/CIDR`,
    );
  }

  return normalized.length === 1 ? normalized[0] : normalized;
}
