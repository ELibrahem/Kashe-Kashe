import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hashSecret } from '../../common/utils/argon.util.js';
import { User, UserRole } from '../users/entities/user.entity.js';
import { AuthService } from './auth.service.js';

const auth = {
  accessTtlSeconds: 900,
  refreshTtlDays: 30,
  otpTtlSeconds: 600,
  otpResendCooldownSeconds: 60,
  otpMaxAttempts: 5,
} as never;

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: '15',
    name: 'Layla Haddad',
    email: 'layla@example.com',
    phone: '+963912345678',
    passwordHash: 'hash',
    role: UserRole.Customer,
    isActive: true,
    emailVerifiedAt: null,
    createdAt: new Date('2026-11-26T09:00:00Z'),
    updatedAt: new Date('2026-11-26T09:00:00Z'),
    ...overrides,
  }) as User;

const build = () => {
  const dataSource = {
    transaction: vi.fn(async (callback: (manager: unknown) => Promise<unknown>) => callback({})),
  };
  const users = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    createCustomer: vi.fn(),
    markEmailVerified: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const refreshTokens = { revoke: vi.fn().mockResolvedValue(undefined) };
  const tokens = { issue: vi.fn(), rotate: vi.fn() };
  const verification = {
    prepare: vi.fn(),
    persist: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockResolvedValue(undefined),
    verify: vi.fn(),
    resend: vi.fn().mockResolvedValue(undefined),
  };
  const service = new AuthService(
    dataSource as never,
    users as never,
    refreshTokens as never,
    tokens as never,
    verification as never,
    auth,
  );

  return { service, dataSource, users, refreshTokens, tokens, verification };
};

const rejection = async (promise: Promise<unknown>): Promise<ApiException> => {
  try {
    await promise;
  } catch (error) {
    return error as ApiException;
  }

  throw new Error('Expected the call to reject.');
};

const registerDto = {
  name: 'Layla Haddad',
  email: '  LAYLA@Example.com ',
  password: 'S3cure!Passw0rd',
  phone: '+963912345678',
};

describe('AuthService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('register', () => {
    it('creates an unverified customer and never issues tokens', async () => {
      const { service, users, tokens, verification } = build();
      const prepared = {
        code: '123456',
        codeHash: '$argon2id$v=19$m=19456,t=2,p=1$digest',
        expiresAt: new Date(Date.now() + 600_000),
      };

      users.findByEmail.mockResolvedValue(null);
      users.createCustomer.mockImplementation(async (input: Record<string, unknown>) =>
        makeUser(input as Partial<User>),
      );
      verification.prepare.mockResolvedValue(prepared);

      const result = await service.register(registerDto);

      expect(result).not.toHaveProperty('accessToken');
      expect(result).not.toHaveProperty('refreshToken');
      expect(tokens.issue).not.toHaveBeenCalled();
      expect(result.user).toEqual(
        expect.objectContaining({ email: 'layla@example.com', role: UserRole.Customer }),
      );
      expect(result.verification.expiresAt).toBe(prepared.expiresAt.toISOString());

      const input = users.createCustomer.mock.calls[0][0] as {
        email: string;
        passwordHash: string;
      };

      expect(users.findByEmail).toHaveBeenCalledWith('layla@example.com');
      expect(input.email).toBe('layla@example.com');
      expect(input.passwordHash).toMatch(/^\$argon2id\$/);
      expect(input.passwordHash).not.toContain(registerDto.password);
      expect(verification.persist).toHaveBeenCalledWith(
        '15',
        prepared.codeHash,
        prepared.expiresAt,
        expect.anything(),
      );
      expect(verification.send).toHaveBeenCalledWith(expect.anything(), prepared.code);
    });

    it('rejects a duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
      const { service, users } = build();

      users.findByEmail.mockResolvedValue(makeUser());

      const error = await rejection(service.register(registerDto));

      expect(error.getStatus()).toBe(409);
      expect(error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('rolls back the account when the verification email cannot be sent', async () => {
      const { service, users, verification } = build();

      users.findByEmail.mockResolvedValue(null);
      users.createCustomer.mockResolvedValue(makeUser());
      verification.prepare.mockResolvedValue({
        code: '123456',
        codeHash: '$argon2id$digest',
        expiresAt: new Date(Date.now() + 600_000),
      });
      verification.send.mockRejectedValue(
        new ApiException(503, 'EMAIL_DELIVERY_FAILED', 'Delivery failed.'),
      );

      const error = await rejection(service.register(registerDto));

      expect(error.code).toBe('EMAIL_DELIVERY_FAILED');
      expect(users.remove).toHaveBeenCalledWith('15');
    });
  });

  describe('login', () => {
    it('returns the same 401 for an unknown email and never issues tokens', async () => {
      const { service, users, tokens } = build();

      users.findByEmail.mockResolvedValue(null);

      const error = await rejection(
        service.login({ email: 'nobody@example.com', password: 'S3cure!Passw0rd' }),
      );

      expect(error.getStatus()).toBe(401);
      expect(error.code).toBe('INVALID_CREDENTIALS');
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('returns 401 INVALID_CREDENTIALS for a wrong password', async () => {
      const { service, users, tokens } = build();

      users.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await hashSecret('Different1'), emailVerifiedAt: new Date() }),
      );

      const error = await rejection(
        service.login({ email: 'layla@example.com', password: 'S3cure!Passw0rd' }),
      );

      expect(error.code).toBe('INVALID_CREDENTIALS');
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('returns 403 ACCOUNT_INACTIVE for a deactivated account', async () => {
      const { service, users, tokens } = build();

      users.findByEmail.mockResolvedValue(
        makeUser({
          passwordHash: await hashSecret('S3cure!Passw0rd'),
          emailVerifiedAt: new Date(),
          isActive: false,
        }),
      );

      const error = await rejection(
        service.login({ email: 'layla@example.com', password: 'S3cure!Passw0rd' }),
      );

      expect(error.getStatus()).toBe(403);
      expect(error.code).toBe('ACCOUNT_INACTIVE');
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('returns 403 EMAIL_NOT_VERIFIED and issues no tokens before verification', async () => {
      const { service, users, tokens } = build();

      users.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await hashSecret('S3cure!Passw0rd'), emailVerifiedAt: null }),
      );

      const error = await rejection(
        service.login({ email: 'layla@example.com', password: 'S3cure!Passw0rd' }),
      );

      expect(error.getStatus()).toBe(403);
      expect(error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('issues tokens for a verified account and strips the password hash', async () => {
      const { service, users, tokens } = build();
      const pair = {
        accessToken: 'access',
        refreshToken: 'rt_value',
        tokenType: 'Bearer' as const,
        expiresIn: 900,
      };

      users.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: await hashSecret('S3cure!Passw0rd'), emailVerifiedAt: new Date() }),
      );
      tokens.issue.mockResolvedValue(pair);

      const result = await service.login({
        email: 'layla@example.com',
        password: 'S3cure!Passw0rd',
      });

      expect(result).toEqual({ ...pair, user: expect.objectContaining({ id: 15 }) });
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain('$argon2');
      expect(tokens.issue).toHaveBeenCalledTimes(1);
    });
  });

  describe('logout', () => {
    it('revokes the supplied refresh token scoped to the authenticated user', async () => {
      const { service, users, refreshTokens } = build();

      users.findById.mockResolvedValue(makeUser());

      await service.logout(
        { sub: '15', role: UserRole.Customer, jti: 'jti-1' },
        { refreshToken: 'rt_value' },
      );

      expect(refreshTokens.revoke).toHaveBeenCalledWith('15', 'rt_value');
    });

    it('revokes every active token when allDevices is requested', async () => {
      const { service, users, refreshTokens } = build();

      users.findById.mockResolvedValue(makeUser());

      await service.logout(
        { sub: '15', role: UserRole.Customer, jti: 'jti-1' },
        { allDevices: true },
      );

      expect(refreshTokens.revoke).toHaveBeenCalledWith('15', undefined);
    });

    it('revokes every active token when no refresh token is supplied', async () => {
      const { service, users, refreshTokens } = build();

      users.findById.mockResolvedValue(makeUser());

      await service.logout({ sub: '15', role: UserRole.Customer, jti: 'jti-1' }, {});

      expect(refreshTokens.revoke).toHaveBeenCalledWith('15', undefined);
    });

    it('rejects a token whose user no longer exists', async () => {
      const { service, users, refreshTokens } = build();

      users.findById.mockResolvedValue(null);

      const error = await rejection(
        service.logout({ sub: 'missing', role: UserRole.Customer, jti: 'jti-1' }, {}),
      );

      expect(error.getStatus()).toBe(401);
      expect(refreshTokens.revoke).not.toHaveBeenCalled();
    });
  });
});
