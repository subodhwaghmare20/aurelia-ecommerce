import type { ConnectOptions } from 'mongoose';
import { envConfig } from './env.config';

export interface DatabaseConfig {
  readonly uri: string;
  readonly options: ConnectOptions;
}

export const databaseConfig: DatabaseConfig = {
  uri: envConfig.mongoDbUri,
  options: {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    minPoolSize: 2,
    autoIndex: !envConfig.isProduction,
  },
};
