import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { User, UserRole } from '../users/entities/user.entity.js';
import { TokenService } from './token.service.js';

const auth = { accessTtlSeconds: 900, refreshTtlDays: 30 } as never;

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: '1',
    name: 'Layla',
    email: 'layla@example.com',
    phone: '+963912345678',
    passwordHash: 'hash',
    role: UserRole.Customer,
    isActive: true,
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as User;

const build = () => {
  const jwt = new JwtService({
    secret: 'test-secret-that-is-at-least-32-characters-long',
    signOptions: { expiresIn: 900 },
  });
  const refreshTokens = {
    issue: vi.fn().mockResolvedValue(undefined),
    rotate: vi.fn(),
  };
  const service = new TokenService(jwt, refreshTokens as never, auth);

  return { service, jwt, refreshTokens };
};

const rejection = async (promise: Promise<unknown>): Promise<ApiException> => {
  try {
    await promise;
  } catch (error) {
    return error as ApiException;
  }

  throw new Error('Expected the call to reject.');
};

describe('TokenService', () => {
  it('issues a 15-minute access token and persists only the refresh digest', async () => {
    const { service, jwt, refreshTokens } = build();
    const pair = await service.issue(makeUser());

    expect(pair.tokenType).toBe('Bearer');
    expect(pair.expiresIn).toBe(900);
    expect(pair.refreshToken).toMatch(/^rt_/);

    const payload = jwt.verify<{
      sub: string;
      role: string;
      jti: string;
      iat: number;
      exp: number;
    }>(pair.accessToken);

    expect(payload.sub).toBe('1');
    expect(payload.role).toBe(UserRole.Customer);
    expect(payload.jti).toEqual(expect.any(String));
    expect(payload.exp - payload.iat).toBe(900);

    expect(refreshTokens.issue).toHaveBeenCalledWith(
      '1',
      pair.refreshToken,
      expect.any(Date),
    );

    const expiresAt = refreshTokens.issue.mock.calls[0][2] as Date;

    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  });

  it('returns a fresh pair when rotation succeeds', async () => {
    const { service, refreshTokens } = build();

    refreshTokens.rotate.mockResolvedValue({
      status: 'ok',
      user: makeUser(),
      refreshToken: 'rt_rotated',
    });

    const pair = await service.rotate('rt_original');

    expect(pair.refreshToken).toBe('rt_rotated');
    expect(pair.accessToken).toEqual(expect.any(String));
    expect(refreshTokens.rotate).toHaveBeenCalledWith('rt_original');
  });

  it.each([
    ['inactive', 403, 'ACCOUNT_INACTIVE'],
    ['unverified', 403, 'EMAIL_NOT_VERIFIED'],
    ['invalid', 401, 'UNAUTHENTICATED'],
    ['reuse', 401, 'UNAUTHENTICATED'],
    ['expired', 401, 'UNAUTHENTICATED'],
  ])('maps a %s rotation result to %i %s', async (status, httpStatus, code) => {
    const { service, refreshTokens } = build();

    refreshTokens.rotate.mockResolvedValue({ status });

    const error = await rejection(service.rotate('rt_original'));

    expect(error).toBeInstanceOf(ApiException);
    expect(error.getStatus()).toBe(httpStatus);
    expect(error.code).toBe(code);
  });
});
