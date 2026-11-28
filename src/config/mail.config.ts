import { registerAs } from '@nestjs/config';

export const mailConfig = registerAs('mail', () => {
  const host = process.env.MAIL_HOST?.trim() ?? '';
  const user = process.env.MAIL_USER?.trim() ?? '';
  const password = process.env.MAIL_PASSWORD ?? '';
  const from = process.env.MAIL_FROM?.trim() ?? '';

  return {
    host,
    port: Number(process.env.MAIL_PORT ?? 587),
    secure: process.env.MAIL_SECURE === 'true',
    user,
    password,
    from,
    configured: Boolean(host && user && password && from),
  };
});
