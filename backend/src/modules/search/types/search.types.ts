import type { PaginationMeta } from '../../../utils/pagination.util';
import type {
  ProductAvailability,
  ProductSortOption,
  PublicProductDto,
} from '../../products/types/product.types';

export interface SearchQueryInput {
  readonly q: string;
  readonly page: number;
  readonly limit: number;
  readonly skip: number;
  readonly sort: ProductSortOption;
  readonly categories: readonly string[];
  readonly brands: readonly string[];
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly minRating?: number;
  readonly minDiscount?: number;
  readonly availability?: ProductAvailability;
  readonly includeOutOfStock: boolean;
  readonly featured?: boolean;
  readonly attributes: Readonly<Record<string, string>>;
}

export interface SearchSuggestionProduct {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly brandName: string;
  readonly sellingPrice: number;
  readonly originalPrice: number;
  readonly thumbnailUrl: string;
}

export interface SearchSuggestionCategory {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface SearchSuggestionsData {
  readonly query: string;
  readonly products: readonly SearchSuggestionProduct[];
  readonly categories: readonly SearchSuggestionCategory[];
  readonly popularSearches: readonly string[];
}

export interface SearchFacetItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly count: number;
}

export interface SearchFacetAttributeValue {
  readonly value: string;
  readonly count: number;
}

export interface SearchFacetAttributeGroup {
  readonly key: string;
  readonly values: readonly SearchFacetAttributeValue[];
}

export interface SearchFacetsData {
  readonly categories: readonly SearchFacetItem[];
  readonly brands: readonly SearchFacetItem[];
  readonly priceRange: {
    readonly min: number;
    readonly max: number;
  };
  readonly attributes: readonly SearchFacetAttributeGroup[];
}

export interface SearchResponseData {
  readonly query: string;
  readonly products: readonly PublicProductDto[];
  readonly pagination: PaginationMeta;
  readonly facets: SearchFacetsData;
  readonly relatedCategories: readonly SearchSuggestionCategory[];
}

export interface SearchAnalyticsInput {
  readonly eventType: 'search' | 'click';
  readonly query: string;
  readonly resultCount?: number;
  readonly filterKeys?: readonly string[];
  readonly clickedProductSlug?: string;
}
