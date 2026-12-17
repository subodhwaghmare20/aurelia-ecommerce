import { Router } from 'express';
import { asyncHandler } from '../../../utils/async-handler.util';
import { searchController } from '../controllers/search.controller';

const searchRouter = Router();

searchRouter.get('/', asyncHandler(searchController.search));
searchRouter.get('/suggestions', asyncHandler(searchController.getSuggestions));
searchRouter.get('/filters', asyncHandler(searchController.getFilterOptions));
searchRouter.post('/analytics', asyncHandler(searchController.recordAnalytics));

export { searchRouter };
