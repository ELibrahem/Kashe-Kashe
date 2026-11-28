import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hashSecret, verifySecret } from '../../common/utils/argon.util.js';
import { authConfig } from '../../config/auth.config.js';
import { EmailVerificationCodesService } from '../users/email-verification-codes.service.js';
import type { User } from '../users/entities/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { MailService } from './mail.service.js';
import { generateOtp } from './utils/otp.util.js';

export interface PreparedCode {
  code: string;
  codeHash: string;
  expiresAt: Date;
}

const invalidCode = (): ApiException =>
  new ApiException(
    422,
    'INVALID_VERIFICATION_CODE',
    'The verification code is invalid or has expired.',
  );

@Injectable()
export class VerificationService {
  constructor(
    private readonly users: UsersService,
    private readonly codes: EmailVerificationCodesService,
    private readonly mail: MailService,
    @Inject(authConfig.KEY)
    private readonly auth: ConfigType<typeof authConfig>,
  ) {}

  /** Generates a code and its Argon2id digest; nothing is persisted yet. */
  async prepare(): Promise<PreparedCode> {
    const code = generateOtp();
    const codeHash = await hashSecret(code);
    const expiresAt = new Date(Date.now() + this.auth.otpTtlSeconds * 1000);

    return { code, codeHash, expiresAt };
  }

  async persist(
    userId: string,
    codeHash: string,
    expiresAt: Date,
    manager?: EntityManager,
  ): Promise<void> {
    await this.codes.issue(userId, codeHash, expiresAt, manager);
  }

  async send(user: User, code: string): Promise<void> {
    await this.mail.sendVerificationCode(
      user.email,
      code,
      Math.max(1, Math.ceil(this.auth.otpTtlSeconds / 60)),
    );
  }

  async verify(email: string, code: string): Promise<User> {
    const user = await this.users.findByEmail(email);

    if (!user) {
      throw invalidCode();
    }

    const record = await this.codes.findLatestActive(user.id);

    if (!record) {
      throw invalidCode();
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      throw invalidCode();
    }

    if (record.attemptCount >= this.auth.otpMaxAttempts) {
      throw invalidCode();
    }

    const matches = await verifySecret(record.codeHash, code);

    if (!matches) {
      // Committed before throwing so the attempt limit cannot be bypassed.
      await this.codes.incrementAttempts(record.id);

      throw invalidCode();
    }

    const consumed = await this.codes.consume(record.id);

    if (!consumed) {
      throw invalidCode();
    }

    await this.users.markEmailVerified(user.id);
    user.emailVerifiedAt = new Date();

    return user;
  }

  /**
   * Always resolves silently. Unknown or already-verified accounts produce no
   * email, and the cooldown is enforced server-side without revealing whether
   * the address exists.
   */
  async resend(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);

    if (!user || user.emailVerifiedAt) {
      return;
    }

    const latest = await this.codes.findLatest(user.id);

    if (
      latest &&
      Date.now() - latest.createdAt.getTime() < this.auth.otpResendCooldownSeconds * 1000
    ) {
      return;
    }

    const prepared = await this.prepare();

    // Deliver first: a failed SMTP send must not invalidate the code the user
    // already holds. Persisting afterwards invalidates the previous code.
    await this.send(user, prepared.code);
    await this.persist(user.id, prepared.codeHash, prepared.expiresAt);
  }
}
