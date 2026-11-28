import type { ValidationError } from 'class-validator';
import { ApiException, type ApiErrorDetail } from '../exceptions/api.exception.js';

const flatten = (errors: ValidationError[], parent = ''): ApiErrorDetail[] =>
  errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = error.constraints
      ? [{ field, issue: Object.values(error.constraints).join('; ') }]
      : [];

    return [...own, ...flatten(error.children ?? [], field)];
  });

export const validationExceptionFactory = (errors: ValidationError[]): ApiException =>
  new ApiException(422, 'VALIDATION_ERROR', 'Request validation failed.', flatten(errors));
