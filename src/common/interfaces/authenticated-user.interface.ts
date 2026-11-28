import type { UserRole } from '../../modules/users/entities/user.entity.js';

export interface AuthenticatedUser {
  sub: string;
  role: UserRole;
  jti: string;
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  jti: string;
  iat?: number;
  exp?: number;
}
