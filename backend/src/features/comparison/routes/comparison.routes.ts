import { Router } from 'express';
import { asyncHandler } from '../../../utils/async-handler.util';
import { comparisonController } from '../controllers/comparison.controller';

export function createComparisonRouter(): Router {
  const router = Router();
  router.post('/', asyncHandler(comparisonController.compare));
  return router;
}
