import { ConfigService } from '@nestjs/config';
import { resolveValidatedJwtExpiresIn } from './jwt-secret.util';

describe('jwt-secret.util expiresIn validation', () => {
  it('accepts valid JWT_EXPIRES_IN strings and defaults to 1h when omitted', () => {
    expect(resolveValidatedJwtExpiresIn(new ConfigService({}))).toBe('1h');
    expect(resolveValidatedJwtExpiresIn(new ConfigService({ JWT_EXPIRES_IN: '30m' }))).toBe('30m');
    expect(resolveValidatedJwtExpiresIn(new ConfigService({ JWT_EXPIRES_IN: '3600' }))).toBe(3600);
  });

  it('rejects invalid or non-positive JWT_EXPIRES_IN values at startup', () => {
    for (const bad of ['invalid-ttl', '0h', '-5m', '0', 'abc123', '']) {
      expect(() =>
        resolveValidatedJwtExpiresIn(new ConfigService({ JWT_EXPIRES_IN: bad })),
      ).toThrow(/JWT_EXPIRES_IN/);
    }
  });
});
