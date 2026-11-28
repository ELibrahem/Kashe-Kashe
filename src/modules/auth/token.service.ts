import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { generateRefreshToken } from '../../common/utils/refresh-token.util.js';
import { authConfig } from '../../config/auth.config.js';
import { RefreshTokensService } from '../users/refresh-tokens.service.js';
import type { User } from '../users/entities/user.entity.js';
import type { AuthTokens } from './dto/auth-response.dto.js';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly refreshTokens: RefreshTokensService,
    @Inject(authConfig.KEY)
    private readonly auth: ConfigType<typeof authConfig>,
  ) {}

  async issue(user: User): Promise<AuthTokens> {
    const accessToken = await this.signAccessToken(user);
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + this.auth.refreshTtlDays * 86_400_000);

    await this.refreshTokens.issue(user.id, refreshToken, expiresAt);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.auth.accessTtlSeconds,
    };
  }

  async rotate(rawToken: string): Promise<AuthTokens> {
    const result = await this.refreshTokens.rotate(rawToken);

    switch (result.status) {
      case 'ok':
        return {
          accessToken: await this.signAccessToken(result.user),
          refreshToken: result.refreshToken,
          tokenType: 'Bearer',
          expiresIn: this.auth.accessTtlSeconds,
        };
      case 'inactive':
        throw new ApiException(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated.');
      case 'unverified':
        throw new ApiException(
          403,
          'EMAIL_NOT_VERIFIED',
          'Verify your email address before signing in.',
        );
      default:
        throw new ApiException(401, 'UNAUTHENTICATED', 'Invalid or expired refresh token.');
    }
  }

  private signAccessToken(user: User): Promise<string> {
    return this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      jti: randomUUID(),
    });
  }
}
