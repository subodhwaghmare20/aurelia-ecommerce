export const APP_DEFAULTS = {
  APPLICATION_NAME: 'E-Commerce Platform API',
  API_VERSION: 'v1',
  PORT: 5000,
  NODE_ENV: 'development',
  FRONTEND_URL: 'http://localhost:4200,http://localhost:4000',
} as const;

export const MONGOOSE_READY_STATES = {
  DISCONNECTED: 0,
  CONNECTED: 1,
  CONNECTING: 2,
  DISCONNECTING: 3,
} as const;
