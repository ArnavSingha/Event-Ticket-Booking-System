import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser; path?: string }>();
    const user = request.user;

    if (!user || !requiredRoles.includes(user.role)) {
      this.logger.warn(
        `RBAC denied access to ${request.path ?? 'route'} for user=${user?.id ?? 'anonymous'} role=${user?.role ?? 'none'}`,
      );
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
