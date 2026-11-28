import { describe, expect, it } from 'vitest';
import { hashSecret, verifySecret } from './argon.util.js';

describe('argon.util', () => {
  it('hashes with Argon2id and never returns the plaintext', async () => {
    const plain = 'S3cure!Passw0rd';
    const digest = await hashSecret(plain);

    expect(digest.startsWith('$argon2id$')).toBe(true);
    expect(digest).not.toContain(plain);
    expect(digest.length).toBeGreaterThan(50);
  });

  it('verifies the correct secret and rejects a wrong one', async () => {
    const digest = await hashSecret('correct horse battery staple');

    await expect(verifySecret(digest, 'correct horse battery staple')).resolves.toBe(true);
    await expect(verifySecret(digest, 'wrong')).resolves.toBe(false);
  });

  it('salts each hash so identical secrets produce different digests', async () => {
    const [first, second] = await Promise.all([hashSecret('same'), hashSecret('same')]);

    expect(first).not.toBe(second);
  });

  it('returns false instead of throwing for a malformed digest', async () => {
    await expect(verifySecret('not-a-hash', 'x')).resolves.toBe(false);
  });
});
