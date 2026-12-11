import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: jest.Mock;
      create: jest.Mock;
    };
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
    };
    service = new AuthService(prisma as unknown as PrismaService, jwtService as unknown as JwtService);
  });

  it('normalizes email and always creates a USER account without exposing passwordHash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: 'hashed-secret',
      role: Role.USER,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });

    const result = await service.register({
      email: '  Alice@Example.COM ',
      name: 'Alice',
      password: 'Password123!',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'alice@example.com' },
    });
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'alice@example.com',
          name: 'Alice',
          role: Role.USER,
        }),
      }),
    );
    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.user).toEqual({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      role: Role.USER,
    });
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate email registration with ConflictException', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

    await expect(
      service.register({
        email: 'alice@example.com',
        name: 'Alice',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('logs in valid user with matching Argon2id password', async () => {
    const hash = await argon2.hash('Password123!');
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: hash,
      role: Role.USER,
      createdAt: new Date(),
    });

    const result = await service.login({
      email: 'ALICE@example.com',
      password: 'Password123!',
    });

    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.user.role).toBe(Role.USER);
  });

  it('rejects wrong password or unknown email with generic UnauthorizedException', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({ email: 'nobody@example.com', password: 'Password123!' }),
    ).rejects.toThrow(UnauthorizedException);

    const hash = await argon2.hash('Password123!');
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: hash,
      role: Role.USER,
    });
    await expect(
      service.login({ email: 'alice@example.com', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
