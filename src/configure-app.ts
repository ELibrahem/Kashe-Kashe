import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { HttpErrorFilter } from './common/filters/http-error.filter.js';
import { requestIdMiddleware } from './common/http/request-id.middleware.js';
import { validationExceptionFactory } from './common/http/validation-exception.factory.js';

/**
 * Shared application configuration reused by `main.ts` and future E2E tests so
 * both exercise the exact same pipes, filters, and middleware.
 */
export function configureApp(app: INestApplication): INestApplication {
  const config = app.get(ConfigService);
  const bodyLimit = config.get<string>('REQUEST_BODY_LIMIT') ?? '100kb';
  const corsOrigins = (config.get<string>('CORS_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api/v1');

  // Must run before the body parsers so even malformed-JSON errors carry an id.
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ extended: false, limit: bodyLimit }));

  // Routes with an optional body (logout) must still receive an object.
  app.use((req: { body?: unknown }, _res: unknown, next: () => void) => {
    if (req.body === undefined) {
      req.body = {};
    }
    next();
  });

  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter());
  app.enableShutdownHooks();

  return app;
}
