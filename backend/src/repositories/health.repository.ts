import mongoose from 'mongoose';
import { MONGOOSE_READY_STATES } from '../constants/app.constants';
import type { DatabaseConnectionStatus } from '../types/health.types';

const STATE_MAP: Readonly<Record<number, DatabaseConnectionStatus>> = {
  [MONGOOSE_READY_STATES.DISCONNECTED]: 'disconnected',
  [MONGOOSE_READY_STATES.CONNECTED]: 'connected',
  [MONGOOSE_READY_STATES.CONNECTING]: 'connecting',
  [MONGOOSE_READY_STATES.DISCONNECTING]: 'disconnecting',
};

export class HealthRepository {
  public async getDatabaseStatus(): Promise<DatabaseConnectionStatus> {
    const readyState = mongoose.connection.readyState;
    const status = STATE_MAP[readyState] ?? 'unknown';

    if (status !== 'connected' || !mongoose.connection.db) {
      return status;
    }

    try {
      await mongoose.connection.db.admin().ping();
      return 'connected';
    } catch {
      return 'disconnected';
    }
  }
}

export const healthRepository = new HealthRepository();
