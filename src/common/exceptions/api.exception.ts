import { HttpException } from '@nestjs/common';

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

/**
 * Carries the stable, documented error `code` alongside the HTTP status so the
 * global filter can emit the envelope defined in `api_doc.md` section 2.
 */
export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly errorMessage: string,
    readonly details?: ApiErrorDetail[],
    readonly retryAfterSeconds?: number,
  ) {
    super({ code, message: errorMessage, details }, status);
  }
}
