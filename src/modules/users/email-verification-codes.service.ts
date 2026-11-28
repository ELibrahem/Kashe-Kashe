import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, IsNull, type Repository } from 'typeorm';
import { EmailVerificationCode } from './entities/email-verification-code.entity.js';

@Injectable()
export class EmailVerificationCodesService {
  constructor(
    @InjectRepository(EmailVerificationCode)
    private readonly codes: Repository<EmailVerificationCode>,
  ) {}

  /**
   * Invalidates any outstanding code before inserting the new one, so only a
   * single code is ever valid for a user.
   */
  async issue(
    userId: string,
    codeHash: string,
    expiresAt: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager ? manager.getRepository(EmailVerificationCode) : this.codes;

    await repository.update({ userId, consumedAt: IsNull() }, { consumedAt: new Date() });

    await repository.save(
      repository.create({
        userId,
        codeHash,
        expiresAt,
        consumedAt: null,
        attemptCount: 0,
      }),
    );
  }

  findLatestActive(userId: string): Promise<EmailVerificationCode | null> {
    return this.codes.findOne({
      where: { userId, consumedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
  }

  findLatest(userId: string): Promise<EmailVerificationCode | null> {
    return this.codes.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async incrementAttempts(id: string): Promise<void> {
    await this.codes.increment({ id }, 'attemptCount', 1);
  }

  async consume(id: string): Promise<boolean> {
    const result = await this.codes.update(
      { id, consumedAt: IsNull() },
      { consumedAt: new Date() },
    );

    return (result.affected ?? 0) > 0;
  }
}
