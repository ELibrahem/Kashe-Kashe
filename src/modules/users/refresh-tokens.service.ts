import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull, type Repository } from 'typeorm';
import { authConfig } from '../../config/auth.config.js';
import { generateRefreshToken, hashRefreshToken } from '../../common/utils/refresh-token.util.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { User } from './entities/user.entity.js';

export type RotationResult =
  | { status: 'ok'; user: User; refreshToken: string }
  | { status: 'invalid' | 'reuse' | 'expired' | 'inactive' | 'unverified' };

@Injectable()
export class RefreshTokensService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(RefreshToken)
    private readonly tokens: Repository<RefreshToken>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @Inject(authConfig.KEY)
    private readonly auth: ConfigType<typeof authConfig>,
  ) {}

  /**
   * Persists only the SHA-256 digest of the opaque refresh token. The raw value
   * is returned to the caller and never written to the database.
   */
  async issue(
    userId: string,
    rawToken: string,
    expiresAt: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager ? manager.getRepository(RefreshToken) : this.tokens;

    await repository.save(
      repository.create({
        userId,
        tokenHash: hashRefreshToken(rawToken),
        expiresAt,
        revokedAt: null,
      }),
    );
  }

  /**
   * Rotates a refresh token inside a transaction. The presented token is
   * locked, validated (existence, revocation, expiry), revoked, and replaced.
   * Reusing an already-revoked token revokes every active token for that user.
   */
  async rotate(rawToken: string): Promise<RotationResult> {
    const tokenHash = hashRefreshToken(rawToken);

    return this.dataSource.transaction(async (manager) => {
      const tokens = manager.getRepository(RefreshToken);
      const users = manager.getRepository(User);
      const record = await tokens.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });

      if (!record) {
        return { status: 'invalid' } as const;
      }

      if (record.revokedAt) {
        await tokens.update(
          { userId: record.userId, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );

        return { status: 'reuse' } as const;
      }

      if (record.expiresAt.getTime() <= Date.now()) {
        await tokens.update({ id: record.id }, { revokedAt: new Date() });

        return { status: 'expired' } as const;
      }

      await tokens.update({ id: record.id }, { revokedAt: new Date() });

      const user = await users.findOne({ where: { id: record.userId } });

      if (!user) {
        return { status: 'invalid' } as const;
      }

      if (!user.isActive) {
        return { status: 'inactive' } as const;
      }

      if (!user.emailVerifiedAt) {
        return { status: 'unverified' } as const;
      }

      const nextToken = generateRefreshToken();
      const expiresAt = new Date(Date.now() + this.auth.refreshTtlDays * 86_400_000);

      await tokens.save(
        tokens.create({
          userId: user.id,
          tokenHash: hashRefreshToken(nextToken),
          expiresAt,
          revokedAt: null,
        }),
      );

      return { status: 'ok', user, refreshToken: nextToken } as const;
    });
  }

  /**
   * Revokes the supplied token only when it belongs to `userId`, so one user
   * can never invalidate another user's session. Without a token, every active
   * token for the user is revoked.
   */
  async revoke(userId: string, rawToken?: string): Promise<void> {
    if (rawToken) {
      await this.tokens.update(
        { userId, tokenHash: hashRefreshToken(rawToken), revokedAt: IsNull() },
        { revokedAt: new Date() },
      );

      return;
    }

    await this.tokens.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}
