import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators/rate-limit.decorator.js';
import { ApiException } from '../exceptions/api.exception.js';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_BUCKETS = 10_000;

/**
 * Small fixed-window limiter for sensitive credential endpoints. State is
 * per-process, which is sufficient for a single-instance deployment; a shared
 * store (e.g. Redis) would be required behind multiple instances.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip ?? 'unknown';
    const email =
      options.scope === 'ip+email' && typeof request.body?.email === 'string'
        ? request.body.email.trim().toLowerCase()
        : '';
    const key = options.scope === 'ip+email' ? `${ip}|${email}` : ip;
    const now = Date.now();

    if (this.buckets.size > MAX_TRACKED_BUCKETS) {
      this.prune(now);
    }

    const bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return true;
    }

    if (bucket.count >= options.limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

      throw new ApiException(
        429,
        'TOO_MANY_REQUESTS',
        'Too many requests. Please try again later.',
        undefined,
        retryAfter,
      );
    }

    bucket.count += 1;

    return true;
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
