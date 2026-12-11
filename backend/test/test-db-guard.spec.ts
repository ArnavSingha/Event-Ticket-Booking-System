import { assertSafeTestDatabase } from './test-db-guard';

describe('test-db-guard', () => {
  const originalAllowedHosts = process.env.ALLOWED_TEST_DB_HOSTS;
  const originalAllowedPorts = process.env.ALLOWED_TEST_DB_PORTS;

  afterEach(() => {
    if (originalAllowedHosts === undefined) {
      delete process.env.ALLOWED_TEST_DB_HOSTS;
    } else {
      process.env.ALLOWED_TEST_DB_HOSTS = originalAllowedHosts;
    }
    if (originalAllowedPorts === undefined) {
      delete process.env.ALLOWED_TEST_DB_PORTS;
    } else {
      process.env.ALLOWED_TEST_DB_PORTS = originalAllowedPorts;
    }
  });

  it('rejects development DB, non-exact _test DBs, missing URL, unapproved remote hosts, and unapproved ports', () => {
    delete process.env.ALLOWED_TEST_DB_HOSTS;
    delete process.env.ALLOWED_TEST_DB_PORTS;

    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:pass@localhost:5433/event_booking?schema=public'),
    ).toThrow(/refusing to run destructive E2E tests/);

    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:pass@localhost:5433/arbitrary_test?schema=public'),
    ).toThrow(/exact database name "event_booking_test"/);

    expect(() =>
      assertSafeTestDatabase(
        'postgresql://postgres:pass@prod-db.internal:5432/event_booking_test?schema=public',
      ),
    ).toThrow(/unapproved database host/);

    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:pass@localhost:5439/event_booking_test?schema=public'),
    ).toThrow(/unapproved database port/);

    expect(() => assertSafeTestDatabase(undefined)).toThrow(/DATABASE_URL is not set/);
  });

  it('allows exact event_booking_test on localhost/approved hosts and explicitly allowed ports', () => {
    delete process.env.ALLOWED_TEST_DB_HOSTS;
    delete process.env.ALLOWED_TEST_DB_PORTS;

    expect(
      assertSafeTestDatabase(
        'postgresql://postgres:pass@127.0.0.1:5433/event_booking_test?schema=public',
      ),
    ).toBe('event_booking_test');

    process.env.ALLOWED_TEST_DB_HOSTS = 'ci-postgres,postgres-test';
    process.env.ALLOWED_TEST_DB_PORTS = '5439';
    expect(
      assertSafeTestDatabase(
        'postgresql://postgres:pass@ci-postgres:5439/event_booking_test?schema=public',
      ),
    ).toBe('event_booking_test');
  });
});
