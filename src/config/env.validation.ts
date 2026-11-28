import Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().port().default(5432),
  DB_USERNAME: Joi.string().required(),
  DB_PASSWORD: Joi.string().allow('').required(),
  DB_NAME: Joi.string().required(),
  DB_SSL: Joi.boolean().default(false),

  // Access tokens are signed with this secret and must never be committed.
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL_SECONDS: Joi.number().integer().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().min(1).max(365).default(30),

  // Email verification codes.
  OTP_TTL_SECONDS: Joi.number().integer().min(60).max(3600).default(600),
  OTP_RESEND_COOLDOWN_SECONDS: Joi.number().integer().min(0).max(3600).default(60),
  OTP_MAX_ATTEMPTS: Joi.number().integer().min(1).max(20).default(5),

  // SMTP. Empty values are rejected at runtime by MailService.
  MAIL_HOST: Joi.string().allow('').default(''),
  MAIL_PORT: Joi.number().port().default(587),
  MAIL_SECURE: Joi.boolean().default(false),
  MAIL_USER: Joi.string().allow('').default(''),
  MAIL_PASSWORD: Joi.string().allow('').default(''),
  MAIL_FROM: Joi.string().allow('').default(''),

  CORS_ORIGINS: Joi.string().allow('').default(''),
  REQUEST_BODY_LIMIT: Joi.string().default('100kb'),
});
