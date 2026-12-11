import { RequestIdMiddleware } from './request-id.middleware';
import { getRequestId } from './request-context';
import type { Request, Response } from 'express';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invokeMiddleware(incomingHeader?: string): {
  headerValue: string | undefined;
  contextValue: string | undefined;
} {
  const middleware = new RequestIdMiddleware();
  let headerValue: string | undefined;
  let contextValue: string | undefined;

  const req = {
    header: (name: string) =>
      name.toLowerCase() === 'x-request-id' ? incomingHeader : undefined,
  } as unknown as Request;

  const res = {
    setHeader: (_name: string, value: string) => {
      headerValue = value;
    },
  } as unknown as Response;

  middleware.use(req, res, () => {
    contextValue = getRequestId();
  });

  return { headerValue, contextValue };
}

describe('RequestIdMiddleware', () => {
  it('accepts safe bounded x-request-id and binds it to both response header and ALS context', () => {
    const { headerValue, contextValue } = invokeMiddleware('trace_req-2026.01:span1');
    expect(headerValue).toBe('trace_req-2026.01:span1');
    expect(contextValue).toBe('trace_req-2026.01:span1');
  });

  it('generates a UUID for missing, empty, oversized, or unsafe incoming request IDs', () => {
    const invalidHeaders = [
      undefined,
      '',
      '   ',
      'bad id with spaces',
      'crlf\r\ninjected-header: 1',
      '<script>alert(1)</script>',
      'x'.repeat(65),
    ];

    for (const bad of invalidHeaders) {
      const { headerValue, contextValue } = invokeMiddleware(bad);
      expect(headerValue).toMatch(UUID_V4_REGEX);
      expect(contextValue).toBe(headerValue);
    }
  });
});
