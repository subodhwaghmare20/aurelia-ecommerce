import type { ApiErrorDetail } from '../types/api-response.types';
import type { HttpStatusCode } from '../constants/http-status.constants';

export class ApiError extends Error {
  public readonly statusCode: HttpStatusCode;
  public readonly errors: readonly ApiErrorDetail[];
  public readonly isOperational: boolean;

  constructor(
    statusCode: HttpStatusCode,
    message: string,
    errors: readonly ApiErrorDetail[] = [],
    isOperational = true,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}
