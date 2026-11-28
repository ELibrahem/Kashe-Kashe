import { FindOperator } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { hashRefreshToken } from '../../common/utils/refresh-token.util.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { User, UserRole } from './entities/user.entity.js';
import { RefreshTokensService } from './refresh-tokens.service.js';

interface TokenRow {
  id?: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

class FakeTokenRepository {
  readonly rows: TokenRow[] = [];
  private nextId = 1;

  create(data: Partial<TokenRow>): TokenRow {
    return {
      userId: '',
      tokenHash: '',
      expiresAt: new Date(),
      revokedAt: null,
      ...data,
    };
  }

  async save(entity: TokenRow): Promise<TokenRow> {
    if (!entity.id) {
      entity.id = String(this.nextId);
      this.nextId += 1;
      this.rows.push(entity);
    }

    return entity;
  }

  async findOne(options: { where: Record<string, unknown> }): Promise<TokenRow | null> {
    return this.rows.find((row) => this.matches(row, options.where)) ?? null;
  }

  async update(
    criteria: Record<string, unknown>,
    partial: Partial<TokenRow>,
  ): Promise<{ affected: number }> {
    const matched = this.rows.filter((row) => this.matches(row, criteria));

    for (const row of matched) {
      Object.assign(row, partial);
    }

    return { affected: matched.length };
  }

  private matches(row: TokenRow, criteria: Record<string, unknown>): boolean {
    return Object.entries(criteria).every(([key, value]) => {
      const current = (row as unknown as Record<string, unknown>)[key];

      if (value instanceof FindOperator) {
        if (value.type === 'isNull') {
          return current === null || current === undefined;
        }

        throw new Error(`Unsupported find operator: ${value.type}`);
      }

      return current === value;
    });
  }
}

const auth = { refreshTtlDays: 30 } as never;
const future = () => new Date(Date.now() + 60_000);
const token = (seed: string) => `rt_${seed.repeat(43)}`;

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

const build = (users: User[] = [makeUser()]) => {
  const tokens = new FakeTokenRepository();
  const usersRepository = {
    findOne: async ({ where }: { where: { id: string } }) =>
      users.find((user) => user.id === where.id) ?? null,
  };
  const dataSource = {
    transaction: async (callback: (manager: unknown) => Promise<unknown>) =>
      callback({
        getRepository: (entity: unknown) =>
          entity === RefreshToken ? tokens : usersRepository,
      }),
  };
  const service = new RefreshTokensService(
    dataSource as never,
    tokens as never,
    usersRepository as never,
    auth,
  );

  return { service, tokens };
};

describe('RefreshTokensService', () => {
  it('stores only the SHA-256 digest of a refresh token', async () => {
    const { service, tokens } = build();
    const raw = token('a');

    await service.issue('1', raw, future());

    expect(tokens.rows).toHaveLength(1);
    expect(tokens.rows[0].tokenHash).toBe(hashRefreshToken(raw));
    expect(JSON.stringify(tokens.rows)).not.toContain(raw);
  });

  it('rotates a valid token: revokes the old row and issues a new hashed row', async () => {
    const { service, tokens } = build();
    const raw = token('b');

    await service.issue('1', raw, future());
    const result = await service.rotate(raw);

    expect(result.status).toBe('ok');

    const oldRow = tokens.rows.find((row) => row.tokenHash === hashRefreshToken(raw));

    expect(oldRow?.revokedAt).toBeInstanceOf(Date);
    expect(tokens.rows).toHaveLength(2);

    if (result.status !== 'ok') {
      throw new Error('Expected a successful rotation.');
    }

    const newRow = tokens.rows.find(
      (row) => row.tokenHash === hashRefreshToken(result.refreshToken),
    );

    expect(result.refreshToken).not.toBe(raw);
    expect(newRow?.revokedAt).toBeNull();
    expect(newRow?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  });

  it('detects reuse of a revoked token and revokes every active token for that user', async () => {
    const { service, tokens } = build();
    const first = token('c');
    const second = token('d');

    await service.issue('1', first, future());
    await service.issue('1', second, future());
    tokens.rows[0].revokedAt = new Date();

    const result = await service.rotate(first);

    expect(result.status).toBe('reuse');
    expect(tokens.rows.every((row) => row.revokedAt !== null)).toBe(true);
  });

  it('rejects an expired token and revokes it', async () => {
    const { service, tokens } = build();
    const raw = token('e');

    await service.issue('1', raw, new Date(Date.now() - 1_000));
    const result = await service.rotate(raw);

    expect(result.status).toBe('expired');
    expect(tokens.rows[0].revokedAt).toBeInstanceOf(Date);
  });

  it('rejects an unknown token', async () => {
    const { service } = build();

    await expect(service.rotate(token('f'))).resolves.toEqual({ status: 'invalid' });
  });

  it('refuses to rotate for an inactive user', async () => {
    const { service } = build([makeUser({ isActive: false })]);
    const raw = token('g');

    await service.issue('1', raw, future());

    await expect(service.rotate(raw)).resolves.toEqual({ status: 'inactive' });
  });

  it('refuses to rotate for an unverified user', async () => {
    const { service } = build([makeUser({ emailVerifiedAt: null })]);
    const raw = token('h');

    await service.issue('1', raw, future());

    await expect(service.rotate(raw)).resolves.toEqual({ status: 'unverified' });
  });

  it('revokes a supplied token only when it belongs to the caller', async () => {
    const { service, tokens } = build([makeUser({ id: '1' }), makeUser({ id: '2' })]);
    const mine = token('i');
    const theirs = token('j');

    await service.issue('1', mine, future());
    await service.issue('2', theirs, future());

    await service.revoke('2', mine);

    expect(tokens.rows[0].revokedAt).toBeNull();

    await service.revoke('1', mine);

    expect(tokens.rows[0].revokedAt).toBeInstanceOf(Date);
    expect(tokens.rows[1].revokedAt).toBeNull();
  });

  it('revokes every active token for the user when no token is supplied', async () => {
    const { service, tokens } = build([makeUser({ id: '1' }), makeUser({ id: '2' })]);

    await service.issue('1', token('k'), future());
    await service.issue('1', token('l'), future());
    await service.issue('2', token('m'), future());

    await service.revoke('1');

    expect(tokens.rows[0].revokedAt).toBeInstanceOf(Date);
    expect(tokens.rows[1].revokedAt).toBeInstanceOf(Date);
    expect(tokens.rows[2].revokedAt).toBeNull();
  });
});
