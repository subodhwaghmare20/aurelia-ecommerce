import type { Server } from 'node:http';
import { createApp } from './app';
import { envConfig } from './config/env.config';
import { notificationDispatcherService } from './features/notifications/services/notification-dispatcher.service';
import { notificationRealtimeService } from './features/notifications/services/notification-realtime.service';
import { databaseService } from './services/database.service';
import { productionMaintenanceService } from './services/production-maintenance.service';
import { logger } from './utils/logger.util';

const LOG_CONTEXT = 'Server';

let httpServer: Server | undefined;
let isShuttingDown = false;

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info(LOG_CONTEXT, `Received ${signal}. Starting graceful shutdown...`);

  try {
    if (httpServer) {
      await new Promise<void>((resolve, reject) => {
        httpServer?.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
      logger.info(LOG_CONTEXT, 'HTTP server closed.');
    }

    notificationDispatcherService.stopWorker();
    productionMaintenanceService.stopWorker();
    notificationRealtimeService.shutdown();
    await databaseService.disconnect();
    logger.info(LOG_CONTEXT, 'Graceful shutdown complete.');
    process.exit(exitCode);
  } catch (error) {
    logger.error(LOG_CONTEXT, 'Error during graceful shutdown.', error);
    process.exit(1);
  }
}

function registerProcessHandlers(): void {
  process.on('SIGINT', () => {
    void shutdown('SIGINT', 0);
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM', 0);
  });

  process.on('unhandledRejection', (reason: unknown) => {
    logger.error(LOG_CONTEXT, 'Unhandled promise rejection detected.', reason);
    void shutdown('unhandledRejection', 1);
  });

  process.on('uncaughtException', (error: Error) => {
    logger.error(LOG_CONTEXT, 'Uncaught exception detected.', error);
    void shutdown('uncaughtException', 1);
  });
}

async function bootstrap(): Promise<void> {
  registerProcessHandlers();

  try {
    await databaseService.connect();

    const app = createApp();
    notificationDispatcherService.startWorker();
    productionMaintenanceService.startWorker();
    httpServer = app.listen(envConfig.port, () => {
      logger.info(
        LOG_CONTEXT,
        `${envConfig.appName} listening on port ${envConfig.port} (${envConfig.nodeEnv})`,
      );
      logger.info(
        LOG_CONTEXT,
        `Health endpoint available at http://localhost:${envConfig.port}/api/${envConfig.apiVersion}/health`,
      );
    });
  } catch (error) {
    logger.error(LOG_CONTEXT, 'Failed to bootstrap server.', error);
    process.exit(1);
  }
}

void bootstrap();
