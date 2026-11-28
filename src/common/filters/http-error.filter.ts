import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { ApiException } from '../exceptions/api.exception.js';
import type { RequestWithId } from '../http/request-id.middleware.js';

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown[];
}

const DEFAULT_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  422: 'VALIDATION_ERROR',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithId>();
    const requestId = req.requestId ?? 'unknown';

    if (!res.headersSent) {
      res.setHeader('X-Request-Id', requestId);
    }

    const { status, body, retryAfter } = this.toError(exception);

    if (retryAfter !== undefined) {
      res.setHeader('Retry-After', String(retryAfter));
    }

    if (status >= 500) {
      this.logger.error(
        `${requestId} ${req.method} ${req.originalUrl} -> ${status}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    res.status(status).json({ error: { ...body, requestId } });
  }

  private toError(exception: unknown): {
    status: number;
    body: ErrorBody;
    retryAfter?: number;
  } {
    if (exception instanceof ApiException) {
      return {
        status: exception.getStatus(),
        body: {
          code: exception.code,
          message: exception.errorMessage,
          ...(exception.details ? { details: exception.details } : {}),
        },
        retryAfter: exception.retryAfterSeconds,
      };
    }

    if (exception instanceof QueryFailedError) {
      const driverError = exception.driverError as { code?: string } | undefined;

      if (driverError?.code === '23505') {
        return {
          status: 409,
          body: { code: 'CONFLICT', message: 'Resource already exists.' },
        };
      }

      this.logger.error('Unhandled database error', exception.stack);

      return {
        status: 500,
        body: { code: 'INTERNAL_ERROR', message: 'Unexpected error.' },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'string') {
        return {
          status,
          body: { code: DEFAULT_CODES[status] ?? 'ERROR', message: response },
        };
      }

      const record = response as Record<string, unknown>;
      const message = Array.isArray(record.message)
        ? record.message.join('; ')
        : typeof record.message === 'string'
          ? record.message
          : 'Request failed.';

      return {
        status,
        body: {
          code:
            typeof record.code === 'string'
              ? record.code
              : (DEFAULT_CODES[status] ?? 'ERROR'),
          message,
        },
      };
    }

    return {
      status: 500,
      body: { code: 'INTERNAL_ERROR', message: 'Unexpected error.' },
    };
  }
}
