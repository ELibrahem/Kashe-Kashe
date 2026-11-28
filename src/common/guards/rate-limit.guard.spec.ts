import { describe, expect, it } from 'vitest';
import { ApiException } from '../exceptions/api.exception.js';
import { RateLimitGuard } from './rate-limit.guard.js';

const reflectorFor = (options: unknown) =>
  ({ getAllAndOverride: () => options }) as never;

const contextFor = (ip: string, email?: string) =>
  ({
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ ip, body: email ? { email } : {} }),
    }),
  }) as never;

const catchStatus = (fn: () => unknown): ApiException => {
  try {
    fn();
  } catch (error) {
    return error as ApiException;
  }

  throw new Error('Expected the guard to throw.');
};

describe('RateLimitGuard', () => {
  it('allows requests up to the limit, then rejects with 429 and Retry-After', () => {
    const guard = new RateLimitGuard(
      reflectorFor({ limit: 2, windowMs: 60_000, scope: 'ip+email' }),
    );
    const context = contextFor('203.0.113.7', 'user@example.com');

    expect(guard.canActivate(context)).toBe(true);
    expect(guard.canActivate(context)).toBe(true);

    const error = catchStatus(() => guard.canActivate(context));

    expect(error).toBeInstanceOf(ApiException);
    expect(error.getStatus()).toBe(429);
    expect(error.code).toBe('TOO_MANY_REQUESTS');
    expect(error.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps separate buckets per IP + email pair', () => {
    const guard = new RateLimitGuard(
      reflectorFor({ limit: 1, windowMs: 60_000, scope: 'ip+email' }),
    );

    expect(guard.canActivate(contextFor('203.0.113.7', 'a@example.com'))).toBe(true);
    expect(guard.canActivate(contextFor('203.0.113.7', 'b@example.com'))).toBe(true);
    expect(guard.canActivate(contextFor('203.0.113.8', 'a@example.com'))).toBe(true);
  });

  it('does nothing on routes without rate-limit metadata', () => {
    const guard = new RateLimitGuard(reflectorFor(undefined));

    expect(guard.canActivate(contextFor('203.0.113.7'))).toBe(true);
  });
});
