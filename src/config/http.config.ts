import { registerAs } from '@nestjs/config';

export const httpConfig = registerAs('http', () => ({
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  bodyLimit: process.env.REQUEST_BODY_LIMIT?.trim() || '100kb',
}));
