import { randomBytes } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { ApiException } from '../../common/exceptions/api.exception.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { hashSecret, verifySecret } from '../../common/utils/argon.util.js';
import { authConfig } from '../../config/auth.config.js';
import { RefreshTokensService } from '../users/refresh-tokens.service.js';
import { UsersService } from '../users/users.service.js';
import {
  toUserResponse,
  type AuthTokens,
  type LoginResponse,
  type RegisterResponse,
  type VerifyEmailResponse,
} from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { LogoutDto } from './dto/logout.dto.js';
import type { RefreshDto } from './dto/refresh.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { ResendVerificationDto } from './dto/resend-verification.dto.js';
import type { VerifyEmailDto } from './dto/verify-email.dto.js';
import { TokenService } from './token.service.js';
import { VerificationService } from './verification.service.js';

const emailAlreadyExists = (): ApiException =>
  new ApiException(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');

@Injectable()
export class AuthService implements OnModuleInit {
  /** Verified against unknown emails so login timing does not reveal accounts. */
  private dummyHash = '';

  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly refreshTokens: RefreshTokensService,
    private readonly tokens: TokenService,
    private readonly verification: VerificationService,
    @Inject(authConfig.KEY)
    private readonly auth: ConfigType<typeof authConfig>,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashSecret(randomBytes(32).toString('hex'));
  }

  /**
   * Creates an unverified customer account. No access or refresh token is
   * issued until the email address is verified.
   */
  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.users.findByEmail(email);

    if (existing) {
      throw emailAlreadyExists();
    }

    const passwordHash = await hashSecret(dto.password);
    const prepared = await this.verification.prepare();

    const user = await this.dataSource.transaction(async (manager) => {
      const created = await this.users.createCustomer(
        { name: dto.name, email, phone: dto.phone, passwordHash },
        manager,
      );

      await this.verification.persist(created.id, prepared.codeHash, prepared.expiresAt, manager);

      return created;
    });

    try {
      await this.verification.send(user, prepared.code);
    } catch (error) {
      // Keep registration atomic from the client's perspective.
      await this.users.remove(user.id);
      throw error;
    }

    return {
      user: toUserResponse(user),
      verification: {
        expiresAt: prepared.expiresAt.toISOString(),
        resendAvailableAt: new Date(
          Date.now() + this.auth.otpResendCooldownSeconds * 1000,
        ).toISOString(),
      },
    };
  }

  async login(dto: LoginDto): Promise<LoginResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.users.findByEmail(email);
    const matches = user
      ? await verifySecret(user.passwordHash, dto.password)
      : await verifySecret(this.dummyHash, dto.password);

    if (!user || !matches) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (!user.isActive) {
      throw new ApiException(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated.');
    }

    if (!user.emailVerifiedAt) {
      throw new ApiException(
        403,
        'EMAIL_NOT_VERIFIED',
        'Verify your email address before signing in.',
      );
    }

    const tokens = await this.tokens.issue(user);

    return { user: toUserResponse(user), ...tokens };
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<VerifyEmailResponse> {
    const user = await this.verification.verify(dto.email.trim().toLowerCase(), dto.code);

    return { user: toUserResponse(user), verified: true };
  }

  async resendVerification(dto: ResendVerificationDto): Promise<void> {
    await this.verification.resend(dto.email.trim().toLowerCase());
  }

  async refresh(dto: RefreshDto): Promise<AuthTokens> {
    return this.tokens.rotate(dto.refreshToken);
  }

  /**
   * Revokes the supplied refresh token only if it belongs to the authenticated
   * user. With `allDevices: true` (or no token supplied) every active token for
   * the user is revoked, so logout always invalidates the session.
   */
  async logout(user: AuthenticatedUser, dto: LogoutDto): Promise<void> {
    const current = await this.users.findById(user.sub);

    if (!current) {
      throw new ApiException(401, 'UNAUTHENTICATED', 'Authentication required.');
    }

    await this.refreshTokens.revoke(user.sub, dto.allDevices ? undefined : dto.refreshToken);
  }
}
