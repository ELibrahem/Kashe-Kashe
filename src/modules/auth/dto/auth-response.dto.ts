import type { User, UserRole } from '../../users/entities/user.entity.js';

export interface UserResponse {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshToken: string;
}

export interface VerificationMetadata {
  expiresAt: string;
  resendAvailableAt: string;
}

export interface RegisterResponse {
  user: UserResponse;
  verification: VerificationMetadata;
}

export interface LoginResponse extends AuthTokens {
  user: UserResponse;
}

export interface VerifyEmailResponse {
  user: UserResponse;
  verified: true;
}

/** Explicit projection: credential columns can never leak by accident. */
export const toUserResponse = (user: User): UserResponse => ({
  id: Number(user.id),
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  isActive: user.isActive,
  createdAt: user.createdAt.toISOString(),
  updatedAt: user.updatedAt.toISOString(),
});
