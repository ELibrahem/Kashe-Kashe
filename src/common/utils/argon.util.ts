import { hash, verify, type HashOptions, argon2id } from 'argon2';

/**
 * OWASP-recommended Argon2id baseline: 19 MiB memory, 2 iterations, 1 lane.
 * Used for both account passwords and email verification codes so a leaked
 * database never exposes a reusable plaintext secret.
 */
export const ARGON2_OPTIONS: HashOptions = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export const hashSecret = (plain: string): Promise<string> => hash(plain, ARGON2_OPTIONS);

export const verifySecret = async (digest: string, plain: string): Promise<boolean> => {
  try {
    return await verify(digest, plain);
  } catch {
    return false;
  }
};
