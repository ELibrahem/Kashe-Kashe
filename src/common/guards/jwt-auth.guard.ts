import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ApiException } from '../exceptions/api.exception.js';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from '../interfaces/authenticated-user.interface.js';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new ApiException(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    const token = header.slice('Bearer '.length).trim();

    if (!token) {
      throw new ApiException(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);

      if (!payload?.sub || !payload.role || !payload.jti) {
        throw new Error('Malformed access token payload.');
      }

      request.user = { sub: String(payload.sub), role: payload.role, jti: payload.jti };

      return true;
    } catch {
      throw new ApiException(401, 'UNAUTHENTICATED', 'Invalid or expired access token.');
    }
  }
}
