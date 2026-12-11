import { Role } from '@prisma/client';
import { resolveSeedCredentials, runSeed, type SeedPrismaClient } from './seed-logic';

describe('seed-logic', () => {
  it('rejects missing passwords outside explicit development+ALLOW_DEMO_SEED=true and rejects staging/preview/unset NODE_ENV', () => {
    for (const nodeEnv of [undefined, '', 'staging', 'preview', 'production', 'development']) {
      expect(() =>
        resolveSeedCredentials({
          NODE_ENV: nodeEnv,
          ALLOW_DEMO_SEED: 'false',
        }),
      ).toThrow();
    }

    for (const nodeEnv of [undefined, 'staging', 'preview', 'production']) {
      expect(() =>
        resolveSeedCredentials({
          NODE_ENV: nodeEnv,
          ALLOW_DEMO_SEED: 'true',
        }),
      ).toThrow();
    }
  });

  it('permits fallback demo passwords only when NODE_ENV=development and ALLOW_DEMO_SEED=true', () => {
    const creds = resolveSeedCredentials({
      NODE_ENV: 'development',
      ALLOW_DEMO_SEED: 'true',
    });

    expect(creds.adminEmail).toBe('admin@stagepass.dev');
    expect(creds.userEmail).toBe('user@stagepass.dev');
    expect(creds.adminPassword.length).toBeGreaterThanOrEqual(12);
    expect(creds.userPassword.length).toBeGreaterThanOrEqual(12);
  });

  it('rejects identical admin and attendee email addresses and weak/demo explicit passwords', () => {
    expect(() =>
      resolveSeedCredentials({
        NODE_ENV: 'staging',
        SEED_ADMIN_EMAIL: 'same@stagepass.dev',
        SEED_USER_EMAIL: 'SAME@stagepass.dev',
        SEED_ADMIN_PASSWORD: 'StrongAdminPassword123!',
        SEED_USER_PASSWORD: 'StrongUserPassword123!',
      }),
    ).toThrow(/same account/i);

    expect(() =>
      resolveSeedCredentials({
        NODE_ENV: 'staging',
        SEED_ADMIN_PASSWORD: 'AdminPass123!',
        SEED_USER_PASSWORD: 'StrongUserPassword123!',
      }),
    ).toThrow(/demo|weak/i);
  });

  it('preflights both accounts atomically inside a transaction with zero unused admin lookup or partial writes', async () => {
    const upsertCalls: Array<{ email: string; role: Role }> = [];
    const findUniqueCalls: string[] = [];

    const txClient = {
      user: {
        findUnique: jest.fn(async ({ where }: { where: { email: string } }): Promise<{ id: string; role: Role } | null> => {
          findUniqueCalls.push(where.email);
          if (where.email === 'admin@stagepass.dev') {
            return { id: 'u-admin', role: Role.USER };
          }
          return { id: 'u-user', role: Role.USER };
        }),
        upsert: jest.fn(async ({ where, update, create }: { where: { email: string }; update: { role: Role }; create: { role: Role } }) => {
          const email = where.email;
          const role = update.role ?? create.role;
          upsertCalls.push({ email, role });
          return { id: email === 'admin@stagepass.dev' ? 'u-admin' : 'u-user' };
        }),
      },
      event: {
        upsert: jest.fn(async () => ({})),
      },
    };

    const mockPrisma: SeedPrismaClient = {
      $transaction: jest.fn(async (fn) => fn(txClient)),
    };

    await runSeed(mockPrisma, {
      NODE_ENV: 'staging',
      SEED_ADMIN_PASSWORD: 'StrongAdminPassword123!',
      SEED_USER_PASSWORD: 'StrongUserPassword123!',
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(findUniqueCalls).toEqual(['admin@stagepass.dev', 'user@stagepass.dev']);
    expect(upsertCalls).toEqual([
      { email: 'admin@stagepass.dev', role: Role.ADMIN },
      { email: 'user@stagepass.dev', role: Role.USER },
    ]);

    // Conflicting ADMIN on attendee email must abort during preflight BEFORE mutating either account
    upsertCalls.length = 0;
    findUniqueCalls.length = 0;
    txClient.user.findUnique.mockImplementation(async ({ where }: { where: { email: string } }) => {
      findUniqueCalls.push(where.email);
      return { id: 'existing-id', role: Role.ADMIN };
    });

    await expect(
      runSeed(mockPrisma, {
        NODE_ENV: 'staging',
        SEED_ADMIN_EMAIL: 'admin@stagepass.dev',
        SEED_USER_EMAIL: 'other-admin@stagepass.dev',
        SEED_ADMIN_PASSWORD: 'StrongAdminPassword123!',
        SEED_USER_PASSWORD: 'StrongUserPassword123!',
      }),
    ).rejects.toThrow(/demote|ADMIN/i);

    expect(upsertCalls).toEqual([]);
    expect(txClient.event.upsert).toHaveBeenCalledTimes(4); // only from first run, 0 additional on failed second run
  });
});
