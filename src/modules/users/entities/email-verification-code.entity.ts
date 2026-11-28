import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { User } from './user.entity.js';

/**
 * Stores only a hash of each 6-digit email verification code. A row is
 * single-use (`consumed_at`), time-bounded (`expires_at`), and attempt-limited
 * (`attempt_count`) so a code cannot be brute-forced after delivery.
 */
@Entity({ name: 'email_verification_codes' })
@Index('idx_email_verification_codes_user_created', ['userId', 'createdAt'])
@Check('chk_email_verification_codes_attempt_count', '"attempt_count" >= 0')
export class EmailVerificationCode {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'BY DEFAULT',
  })
  id: string;

  @Column({ name: 'user_id', type: 'bigint' })
  userId: string;

  @Column({ name: 'code_hash', type: 'varchar', length: 255 })
  codeHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt: Date | null;

  @Column({ name: 'attempt_count', type: 'integer', default: 0 })
  attemptCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_email_verification_codes_user_id',
  })
  user: Relation<User>;
}
