import { Router } from 'express';
import { healthController } from '../controllers/health.controller';
import { asyncHandler } from '../utils/async-handler.util';

const healthRouter = Router();

healthRouter.get('/', asyncHandler(healthController.getHealth));

export { healthRouter };
