import { createHash, randomBytes } from 'node:crypto';

const REFRESH_TOKEN_PREFIX = 'rt_';
const REFRESH_TOKEN_BYTES = 32;

export const generateRefreshToken = (): string =>
  `${REFRESH_TOKEN_PREFIX}${randomBytes(REFRESH_TOKEN_BYTES).toString('base64url')}`;

/**
 * Refresh tokens are high-entropy random values, so a fast SHA-256 digest is
 * sufficient (and keeps lookup indexed). The plaintext token is never stored.
 */
export const hashRefreshToken = (raw: string): string =>
  createHash('sha256').update(raw).digest('hex');
