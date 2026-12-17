import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { envConfig } from '../config/env.config';
import { HTTP_STATUS, type HttpStatusCode } from '../constants/http-status.constants';
import type { ApiErrorDetail } from '../types/api-response.types';
import { ApiError } from '../utils/api-error.util';
import { sendErrorResponse } from '../utils/api-response.util';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'ErrorMiddleware';

interface SyntaxErrorWithStatus extends SyntaxError {
  status?: number;
}

interface PayloadTooLargeErrorLike {
  status?: number;
  statusCode?: number;
  type?: string;
}

function isPayloadTooLargeError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as PayloadTooLargeErrorLike;
  return (
    candidate.type === 'entity.too.large' ||
    candidate.status === HTTP_STATUS.PAYLOAD_TOO_LARGE ||
    candidate.statusCode === HTTP_STATUS.PAYLOAD_TOO_LARGE
  );
}

interface MongoDuplicateError {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

function isJsonSyntaxError(error: unknown): error is SyntaxErrorWithStatus {
  return (
    error instanceof SyntaxError &&
    typeof (error as SyntaxErrorWithStatus).status === 'number' &&
    (error as SyntaxErrorWithStatus).status === HTTP_STATUS.BAD_REQUEST
  );
}

function isMongoDuplicateKeyError(error: unknown): error is MongoDuplicateError {
  return (
    typeof error === 'object' && error !== null && (error as MongoDuplicateError).code === 11000
  );
}

export function errorMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode: HttpStatusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR;
  let message = 'Something went wrong';
  let errors: readonly ApiErrorDetail[] = [];

  if (error instanceof ApiError) {
    statusCode = error.statusCode;
    message = error.message;
    errors = error.errors;
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = `Invalid identifier provided for "${error.path}"`;
    errors = [{ field: error.path, message: 'Invalid format' }];
  } else if (error instanceof mongoose.Error.ValidationError) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Validation failed';
    errors = Object.values(error.errors).map((err) => ({
      field: err.path,
      message: err.message,
    }));
  } else if (isMongoDuplicateKeyError(error)) {
    statusCode = HTTP_STATUS.CONFLICT;
    const fields = Object.keys(error.keyPattern ?? {});
    message = 'A record with the same unique field already exists';
    errors = fields.map((field) => ({
      field,
      message: `${field} must be unique`,
    }));
  } else if (isPayloadTooLargeError(error)) {
    statusCode = HTTP_STATUS.PAYLOAD_TOO_LARGE;
    message = 'Request payload exceeds maximum allowed size';
  } else if (isJsonSyntaxError(error)) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Invalid JSON request payload';
  } else if (error instanceof Error && !envConfig.isProduction) {
    message = error.message || message;
  }

  logger.error(LOG_CONTEXT, `${req.method} ${req.originalUrl} -> ${statusCode}`, error);

  sendErrorResponse(res, message, statusCode, errors);
}
