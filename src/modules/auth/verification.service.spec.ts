import { describe, expect, it, vi } from 'vitest';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hashSecret, verifySecret } from '../../common/utils/argon.util.js';
import { User, UserRole } from '../users/entities/user.entity.js';
import { VerificationService } from './verification.service.js';

const auth = {
  otpTtlSeconds: 600,
  otpResendCooldownSeconds: 60,
  otpMaxAttempts: 5,
} as never;

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: '1',
    name: 'Layla',
    email: 'layla@example.com',
    phone: '+963912345678',
    passwordHash: 'hash',
    role: UserRole.Customer,
    isActive: true,
    emailVerifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as User;

const build = () => {
  const users = {
    findByEmail: vi.fn(),
    markEmailVerified: vi.fn().mockResolvedValue(undefined),
  };
  const codes = {
    issue: vi.fn().mockResolvedValue(undefined),
    findLatestActive: vi.fn(),
    findLatest: vi.fn(),
    incrementAttempts: vi.fn().mockResolvedValue(undefined),
    consume: vi.fn().mockResolvedValue(true),
  };
  const mail = { sendVerificationCode: vi.fn().mockResolvedValue(undefined) };
  const service = new VerificationService(
    users as never,
    codes as never,
    mail as never,
    auth,
  );

  return { service, users, codes, mail };
};

const rejection = async (promise: Promise<unknown>): Promise<ApiException> => {
  try {
    await promise;
  } catch (error) {
    return error as ApiException;
  }

  throw new Error('Expected the call to reject.');
};

describe('VerificationService', () => {
  it('prepares a 6-digit code stored only as an Argon2id digest', async () => {
    const { service } = build();
    const prepared = await service.prepare();

    expect(prepared.code).toMatch(/^\d{6}$/);
    expect(prepared.codeHash).toMatch(/^\$argon2id\$/);
    expect(prepared.codeHash).not.toContain(prepared.code);
    await expect(verifySecret(prepared.codeHash, prepared.code)).resolves.toBe(true);
    expect(prepared.expiresAt.getTime()).toBeGreaterThan(Date.now() + 590_000);
  });

  it('rejects an unknown email with the generic invalid-code error', async () => {
    const { service, users } = build();

    users.findByEmail.mockResolvedValue(null);

    const error = await rejection(service.verify('nobody@example.com', '123456'));

    expect(error.code).toBe('INVALID_VERIFICATION_CODE');
    expect(error.getStatus()).toBe(422);
  });

  it('rejects when no active code exists', async () => {
    const { service, users, codes } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatestActive.mockResolvedValue(null);

    await expect(rejection(service.verify('layla@example.com', '123456'))).resolves.toMatchObject({
      code: 'INVALID_VERIFICATION_CODE',
    });
  });

  it('rejects an expired code', async () => {
    const { service, users, codes } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatestActive.mockResolvedValue({
      id: '10',
      codeHash: await hashSecret('123456'),
      expiresAt: new Date(Date.now() - 1_000),
      attemptCount: 0,
    });

    await expect(rejection(service.verify('layla@example.com', '123456'))).resolves.toMatchObject({
      code: 'INVALID_VERIFICATION_CODE',
    });
    expect(users.markEmailVerified).not.toHaveBeenCalled();
  });

  it('rejects once the attempt limit is reached, even for the correct code', async () => {
    const { service, users, codes } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatestActive.mockResolvedValue({
      id: '10',
      codeHash: await hashSecret('123456'),
      expiresAt: new Date(Date.now() + 60_000),
      attemptCount: 5,
    });

    await expect(rejection(service.verify('layla@example.com', '123456'))).resolves.toMatchObject({
      code: 'INVALID_VERIFICATION_CODE',
    });
    expect(codes.consume).not.toHaveBeenCalled();
    expect(users.markEmailVerified).not.toHaveBeenCalled();
  });

  it('increments the attempt counter on a wrong code', async () => {
    const { service, users, codes } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatestActive.mockResolvedValue({
      id: '10',
      codeHash: await hashSecret('123456'),
      expiresAt: new Date(Date.now() + 60_000),
      attemptCount: 0,
    });

    await rejection(service.verify('layla@example.com', '000000'));

    expect(codes.incrementAttempts).toHaveBeenCalledWith('10');
    expect(codes.consume).not.toHaveBeenCalled();
    expect(users.markEmailVerified).not.toHaveBeenCalled();
  });

  it('consumes the code and marks the email verified on a correct code', async () => {
    const { service, users, codes } = build();
    const user = makeUser();

    users.findByEmail.mockResolvedValue(user);
    codes.findLatestActive.mockResolvedValue({
      id: '10',
      codeHash: await hashSecret('123456'),
      expiresAt: new Date(Date.now() + 60_000),
      attemptCount: 0,
    });

    const verified = await service.verify('layla@example.com', '123456');

    expect(codes.consume).toHaveBeenCalledWith('10');
    expect(users.markEmailVerified).toHaveBeenCalledWith('1');
    expect(verified.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it('sends nothing when the account does not exist', async () => {
    const { service, users, codes, mail } = build();

    users.findByEmail.mockResolvedValue(null);

    await service.resend('nobody@example.com');

    expect(codes.issue).not.toHaveBeenCalled();
    expect(mail.sendVerificationCode).not.toHaveBeenCalled();
  });

  it('sends nothing when the account is already verified', async () => {
    const { service, users, codes, mail } = build();

    users.findByEmail.mockResolvedValue(makeUser({ emailVerifiedAt: new Date() }));

    await service.resend('layla@example.com');

    expect(codes.issue).not.toHaveBeenCalled();
    expect(mail.sendVerificationCode).not.toHaveBeenCalled();
  });

  it('enforces the 60-second resend cooldown server-side', async () => {
    const { service, users, codes, mail } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatest.mockResolvedValue({ createdAt: new Date(Date.now() - 30_000) });

    await service.resend('layla@example.com');

    expect(codes.issue).not.toHaveBeenCalled();
    expect(mail.sendVerificationCode).not.toHaveBeenCalled();
  });

  it('issues and emails a new hashed code once the cooldown has elapsed', async () => {
    const { service, users, codes, mail } = build();

    users.findByEmail.mockResolvedValue(makeUser());
    codes.findLatest.mockResolvedValue({ createdAt: new Date(Date.now() - 61_000) });

    await service.resend('layla@example.com');

    expect(codes.issue).toHaveBeenCalledTimes(1);

    const [userId, codeHash, expiresAt] = codes.issue.mock.calls[0] as [
      string,
      string,
      Date,
    ];

    expect(userId).toBe('1');
    expect(codeHash).toMatch(/^\$argon2id\$/);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 590_000);

    expect(mail.sendVerificationCode).toHaveBeenCalledTimes(1);

    const [to, emailedCode, minutes] = mail.sendVerificationCode.mock.calls[0] as [
      string,
      string,
      number,
    ];

    expect(to).toBe('layla@example.com');
    expect(emailedCode).toMatch(/^\d{6}$/);
    expect(minutes).toBe(10);
    // The digest persisted in the database matches the code actually emailed.
    await expect(verifySecret(codeHash, emailedCode)).resolves.toBe(true);
  });
});
