import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { AuthenticatedUser } from '../common/types/authenticated-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export interface AuthResponse {
  user: AuthenticatedUser;
  accessToken: string;
}

export interface UserProfile extends AuthenticatedUser {
  createdAt: Date;
}

// Precomputed valid Argon2id hash used to equalize timing when login email does not exist.
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHQxMjM0NTY3OA$R8N4G8l0V2pT4Q7qR1yH8wY2x5b3n6m9p0q2r4t6u8w';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    try {
      const created = await this.prisma.user.create({
        data: {
          email,
          name: dto.name.trim(),
          passwordHash,
          // Public registration is strictly locked to USER regardless of caller input.
          role: Role.USER,
        },
      });

      const user: AuthenticatedUser = {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
      };

      const accessToken = await this.signToken(user);
      this.logger.log(`User registered: ${user.id}`);
      return { user, accessToken };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const record = await this.prisma.user.findUnique({ where: { email } });
    if (!record) {
      await argon2.verify(DUMMY_ARGON2_HASH, dto.password).catch(() => false);
      this.logger.warn('Failed login attempt (unknown account)');
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValid = await argon2.verify(record.passwordHash, dto.password);
    if (!isValid) {
      this.logger.warn(`Failed login attempt for user ${record.id}`);
      throw new UnauthorizedException('Invalid email or password');
    }

    const user: AuthenticatedUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
    };

    const accessToken = await this.signToken(user);
    return { user, accessToken };
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const record = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });

    if (!record) {
      throw new UnauthorizedException('User not found');
    }

    return record;
  }

  private signToken(user: AuthenticatedUser): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
  }
}
