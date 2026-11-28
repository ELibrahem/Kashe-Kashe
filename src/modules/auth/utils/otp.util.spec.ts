import { describe, expect, it } from 'vitest';
import { OTP_LENGTH, generateOtp } from './otp.util.js';

describe('generateOtp', () => {
  it('always produces a zero-padded 6-digit code', () => {
    for (let index = 0; index < 500; index += 1) {
      expect(generateOtp()).toMatch(/^\d{6}$/);
    }

    expect(OTP_LENGTH).toBe(6);
  });

  it('is not constant', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateOtp()));

    expect(codes.size).toBeGreaterThan(1);
  });
});
