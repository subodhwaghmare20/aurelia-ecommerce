import type { NextFunction, Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { ApiError } from '../utils/api-error.util';

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(HTTP_STATUS.NOT_FOUND, `Resource not found: ${req.method} ${req.originalUrl}`));
}
