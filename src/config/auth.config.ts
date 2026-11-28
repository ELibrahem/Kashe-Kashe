import { registerAs } from '@nestjs/config';

const positiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const authConfig = registerAs('auth', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET as string,
  accessTtlSeconds: positiveInteger(process.env.JWT_ACCESS_TTL_SECONDS, 900),
  refreshTtlDays: positiveInteger(process.env.REFRESH_TOKEN_TTL_DAYS, 30),
  otpTtlSeconds: positiveInteger(process.env.OTP_TTL_SECONDS, 600),
  otpResendCooldownSeconds: positiveInteger(process.env.OTP_RESEND_COOLDOWN_SECONDS, 60),
  otpMaxAttempts: positiveInteger(process.env.OTP_MAX_ATTEMPTS, 5),
}));
