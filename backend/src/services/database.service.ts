import mongoose from 'mongoose';
import { databaseConfig } from '../config/database.config';
import { envConfig } from '../config/env.config';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'DatabaseService';

class DatabaseService {
  private listenersRegistered = false;

  private registerConnectionListeners(): void {
    if (this.listenersRegistered) {
      return;
    }

    mongoose.connection.on('connected', () => {
      logger.info(LOG_CONTEXT, 'MongoDB connection established.');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info(LOG_CONTEXT, 'MongoDB connection re-established.');
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn(LOG_CONTEXT, 'MongoDB connection lost.');
    });

    mongoose.connection.on('error', (error: Error) => {
      logger.error(LOG_CONTEXT, 'MongoDB connection error encountered.', error);
    });

    this.listenersRegistered = true;
  }

  public async connect(): Promise<void> {
    this.registerConnectionListeners();

    const maxAttempts = envConfig.dbConnectMaxRetries;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        logger.info(LOG_CONTEXT, `Connecting to MongoDB (attempt ${attempt}/${maxAttempts})...`);
        await mongoose.connect(databaseConfig.uri, databaseConfig.options);
        return;
      } catch (error) {
        logger.error(
          LOG_CONTEXT,
          `MongoDB connection attempt ${attempt}/${maxAttempts} failed.`,
          error,
        );
        if (attempt >= maxAttempts) {
          throw error;
        }
        const delayMs = envConfig.dbConnectRetryDelayMs * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  public async disconnect(): Promise<void> {
    if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) {
      return;
    }

    try {
      await mongoose.disconnect();
      logger.info(LOG_CONTEXT, 'MongoDB connection closed gracefully.');
    } catch (error) {
      logger.error(LOG_CONTEXT, 'Failed to close MongoDB connection cleanly.', error);
      throw error;
    }
  }
}

export const databaseService = new DatabaseService();
