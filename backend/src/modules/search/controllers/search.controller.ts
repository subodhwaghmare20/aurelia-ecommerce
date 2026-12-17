import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { searchService, type SearchService } from '../services/search.service';
import {
  parseSearchAnalyticsBody,
  parseSearchQuery,
  parseSuggestionsQuery,
} from '../validators/search-query.validator';

export class SearchController {
  constructor(private readonly service: SearchService = searchService) {}

  public readonly search = async (req: Request, res: Response): Promise<void> => {
    const query = parseSearchQuery(req.query);
    const data = await this.service.search(query);
    sendSuccessResponse(res, data, 'Search completed successfully', HTTP_STATUS.OK);
  };

  public readonly getSuggestions = async (req: Request, res: Response): Promise<void> => {
    const q = parseSuggestionsQuery(req.query);
    const data = await this.service.getSuggestions(q);
    sendSuccessResponse(res, data, 'Search suggestions fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getFilterOptions = async (req: Request, res: Response): Promise<void> => {
    const query = parseSearchQuery(req.query);
    const facets = await this.service.getFilterOptions(query);
    sendSuccessResponse(res, { facets }, 'Filter options fetched successfully', HTTP_STATUS.OK);
  };

  public readonly recordAnalytics = async (req: Request, res: Response): Promise<void> => {
    const payload = parseSearchAnalyticsBody(req.body);
    await this.service.recordAnalytics(payload);
    sendSuccessResponse(res, { recorded: true }, 'Search analytics recorded', HTTP_STATUS.OK);
  };
}

export const searchController = new SearchController();
