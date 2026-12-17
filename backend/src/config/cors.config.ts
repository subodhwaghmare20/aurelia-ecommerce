import type { CorsOptions } from 'cors';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { ApiError } from '../utils/api-error.util';
import { envConfig } from './env.config';

export const corsConfig: CorsOptions = {
  origin(origin, callback) {
    // Allow requests without an Origin header (SSR server calls, curl, health checks)
    if (!origin) {
      callback(null, true);
      return;
    }

    if (envConfig.frontendUrls.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new ApiError(HTTP_STATUS.FORBIDDEN, `CORS policy: Origin "${origin}" is not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
  exposedHeaders: ['X-CSRF-Token'],
};
