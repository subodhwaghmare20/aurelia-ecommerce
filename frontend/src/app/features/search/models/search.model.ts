import type {
  ApiProduct,
  PaginationMeta,
  ProductAvailabilityFilter,
} from '../../../core/models/catalog.model';

export type SearchSortOption =
  | 'relevance'
  | 'price_asc'
  | 'price_desc'
  | 'newest'
  | 'oldest'
  | 'rating'
  | 'popularity'
  | 'discount'
  | 'best_selling';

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
  readonly products: readonly ApiProduct[];
  readonly pagination: PaginationMeta;
  readonly facets: SearchFacetsData;
  readonly relatedCategories: readonly SearchSuggestionCategory[];
}

export interface SearchFilterState {
  readonly q: string;
  readonly page: number;
  readonly limit: number;
  readonly sort: SearchSortOption;
  readonly categories: readonly string[];
  readonly brands: readonly string[];
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly minRating?: number;
  readonly minDiscount?: number;
  readonly availability?: ProductAvailabilityFilter;
  readonly includeOutOfStock?: boolean;
  readonly attributes: Readonly<Record<string, string>>;
}

export interface AutocompleteOption {
  readonly id: string;
  readonly kind: 'product' | 'category' | 'popular' | 'recent';
  readonly label: string;
  readonly route: string;
  readonly queryParams?: Readonly<Record<string, string>>;
  readonly subtitle?: string;
  readonly price?: number;
  readonly thumbnailUrl?: string;
  readonly slug?: string;
}
