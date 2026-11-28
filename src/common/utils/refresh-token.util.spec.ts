import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateRefreshToken, hashRefreshToken } from './refresh-token.util.js';

describe('refresh-token.util', () => {
  it('generates prefixed, high-entropy tokens', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateRefreshToken()));

    expect(tokens.size).toBe(50);

    for (const token of tokens) {
      expect(token).toMatch(/^rt_[A-Za-z0-9_-]{43}$/);
    }
  });

  it('hashes deterministically with SHA-256 and never returns the raw token', () => {
    const raw = generateRefreshToken();
    const digest = hashRefreshToken(raw);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(digest).not.toContain(raw);
  });
});
