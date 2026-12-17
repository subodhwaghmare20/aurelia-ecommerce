import mongoose from 'mongoose';
import { createApp } from '../app';
import { databaseService } from '../services/database.service';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'DatabaseIndexSync';

/**
 * Safely creates all declared Mongoose schema indexes without dropping collections or seeding dummy data.
 * Intended for controlled production deployments where autoIndex is disabled.
 */
async function syncProductionIndexes(): Promise<void> {
  // Ensure every domain model is loaded and registered on Mongoose
  createApp();
  await databaseService.connect();

  try {
    const modelNames = mongoose.modelNames().sort();
    logger.info(LOG_CONTEXT, `Ensuring indexes for ${modelNames.length} Mongoose models...`);

    for (const modelName of modelNames) {
      const model = mongoose.model(modelName);
      await model.createIndexes();
    }

    logger.info(LOG_CONTEXT, `Verified indexes across ${modelNames.length} models.`);
  } finally {
    await databaseService.disconnect();
  }
}

if (require.main === module) {
  syncProductionIndexes()
    .then(() => {
      process.exit(0);
    })
    .catch((error: unknown) => {
      logger.error(LOG_CONTEXT, 'Database index creation failed.', error);
      process.exit(1);
    });
}
