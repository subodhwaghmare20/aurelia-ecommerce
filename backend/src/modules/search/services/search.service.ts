import { logger } from '../../../utils/logger.util';
import { SearchAnalyticsModel } from '../models/search-analytics.model';
import { searchRepository, type SearchRepository } from '../repositories/search.repository';
import type {
  SearchAnalyticsInput,
  SearchFacetsData,
  SearchQueryInput,
  SearchResponseData,
  SearchSuggestionsData,
} from '../types/search.types';

const LOG_CONTEXT = 'SearchService';

export class SearchService {
  constructor(private readonly repository: SearchRepository = searchRepository) {}

  public async search(query: SearchQueryInput): Promise<SearchResponseData> {
    const result = await this.repository.searchProducts(query);

    if (query.q) {
      const filterKeys: string[] = [];
      if (query.categories.length > 0) filterKeys.push('category');
      if (query.brands.length > 0) filterKeys.push('brand');
      if (query.minPrice !== undefined || query.maxPrice !== undefined) filterKeys.push('price');
      if (query.minRating !== undefined) filterKeys.push('rating');
      if (query.minDiscount !== undefined) filterKeys.push('discount');
      if (Object.keys(query.attributes).length > 0) filterKeys.push('attributes');

      void this.recordAnalytics({
        eventType: 'search',
        query: query.q,
        resultCount: result.pagination.totalProducts,
        filterKeys,
      });
    }

    return result;
  }

  public async getSuggestions(query: string): Promise<SearchSuggestionsData> {
    return this.repository.getSuggestions(query);
  }

  public async getFilterOptions(query: SearchQueryInput): Promise<SearchFacetsData> {
    return this.repository.getFilterOptions(query);
  }

  public async recordAnalytics(input: SearchAnalyticsInput): Promise<void> {
    try {
      const count = input.resultCount ?? 0;
      await SearchAnalyticsModel.create({
        eventType: input.eventType,
        normalizedQuery: input.query.toLowerCase(),
        resultCount: count,
        isZeroResult: input.eventType === 'search' && count === 0,
        filterKeys: [...(input.filterKeys ?? [])],
        clickedProductSlug: input.clickedProductSlug ?? null,
        timestamp: new Date(),
      });
    } catch (error) {
      // Non-blocking telemetry: search must never fail if analytics logging fails
      logger.warn(
        LOG_CONTEXT,
        `Failed to record search analytics: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}

export const searchService = new SearchService();
