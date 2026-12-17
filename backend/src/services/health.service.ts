import { envConfig } from '../config/env.config';
import { healthRepository, type HealthRepository } from '../repositories/health.repository';
import type { HealthCheckData } from '../types/health.types';

export class HealthService {
  constructor(private readonly repository: HealthRepository = healthRepository) {}

  public async getHealthStatus(): Promise<HealthCheckData> {
    const databaseStatus = await this.repository.getDatabaseStatus();

    return {
      application: envConfig.appName,
      apiStatus: databaseStatus === 'connected' ? 'operational' : 'degraded',
      serverStatus: 'running',
      databaseStatus,
      environment: envConfig.nodeEnv,
      timestamp: new Date().toISOString(),
    };
  }
}

export const healthService = new HealthService();
