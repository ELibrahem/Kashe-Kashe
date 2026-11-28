import { randomInt } from 'node:crypto';

export const OTP_LENGTH = 6;

const OTP_UPPER_BOUND = 10 ** OTP_LENGTH;

/** Cryptographically secure 6-digit code, zero-padded (`000000`–`999999`). */
export const generateOtp = (): string =>
  randomInt(0, OTP_UPPER_BOUND).toString().padStart(OTP_LENGTH, '0');
