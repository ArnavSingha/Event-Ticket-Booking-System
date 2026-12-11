import { ConfigService } from '@nestjs/config';
import { resolveServerPort, resolveTrustProxy } from './env.util';

describe('env.util startup validation', () => {
  it('validates PORT strictly as an integer between 1 and 65535', () => {
    expect(resolveServerPort(new ConfigService({}))).toBe(3001);
    expect(resolveServerPort(new ConfigService({ PORT: '4000' }))).toBe(4000);

    for (const bad of ['0', '-10', '65536', '3001.5', 'not-a-port']) {
      expect(() => resolveServerPort(new ConfigService({ PORT: bad }))).toThrow(/PORT/);
    }
  });

  it('validates TRUST_PROXY keywords, real IPv4/IPv6 addresses, and CIDR ranges strictly', () => {
    expect(resolveTrustProxy(new ConfigService({}))).toBe(false);
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: 'false' }))).toBe(false);
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: 'loopback' }))).toBe('loopback');
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: 'linklocal' }))).toBe('linklocal');
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: 'uniquelocal' }))).toBe('uniquelocal');
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: '1' }))).toBe(1);
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: '127.0.0.1' }))).toBe('127.0.0.1');
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: '::1' }))).toBe('::1');
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: '172.18.0.0/16' }))).toBe(
      '172.18.0.0/16',
    );
    expect(resolveTrustProxy(new ConfigService({ TRUST_PROXY: '2001:db8::/32' }))).toBe(
      '2001:db8::/32',
    );
    expect(
      resolveTrustProxy(new ConfigService({ TRUST_PROXY: 'loopback, 172.18.0.0/16' })),
    ).toEqual(['loopback', '172.18.0.0/16']);

    const invalidSettings = [
      '0',
      '-1',
      'true',
      '999.0.0.1',
      '10.0.0.256',
      '2001:db8::gggg',
      '10.0.0.0/33',
      '::1/129',
      '10.0.0.0/-1',
      '10.0.0.0/',
      '127.0.0.1, ',
      ',loopback',
    ];
    for (const bad of invalidSettings) {
      expect(() => resolveTrustProxy(new ConfigService({ TRUST_PROXY: bad }))).toThrow(
        /TRUST_PROXY/,
      );
    }
  });
});
