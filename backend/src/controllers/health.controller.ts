import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { healthService, type HealthService } from '../services/health.service';
import { sendSuccessResponse } from '../utils/api-response.util';

export class HealthController {
  constructor(private readonly service: HealthService = healthService) {}

  public readonly getHealth = async (_req: Request, res: Response): Promise<void> => {
    const healthData = await this.service.getHealthStatus();
    const isHealthy = healthData.databaseStatus === 'connected';
    sendSuccessResponse(
      res,
      healthData,
      isHealthy
        ? 'Service health check completed successfully'
        : 'Service degraded: database dependency unavailable',
      isHealthy ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE,
    );
  };
}

export const healthController = new HealthController();
