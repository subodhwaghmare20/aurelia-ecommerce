import type { Response } from 'express';
import { HTTP_STATUS, type HttpStatusCode } from '../constants/http-status.constants';
import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiSuccessResponse,
} from '../types/api-response.types';

export function sendSuccessResponse<T>(
  res: Response,
  data: T,
  message = 'Request completed successfully',
  statusCode: HttpStatusCode = HTTP_STATUS.OK,
): void {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    message,
    data,
  };
  res.status(statusCode).json(payload);
}

export function sendErrorResponse(
  res: Response,
  message = 'Something went wrong',
  statusCode: HttpStatusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR,
  errors: readonly ApiErrorDetail[] = [],
): void {
  const payload: ApiErrorResponse = {
    success: false,
    message,
    errors,
  };
  res.status(statusCode).json(payload);
}
