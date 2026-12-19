import type { PaginationMeta } from '../../../utils/pagination.util';

export type ProductType = 'physical' | 'digital' | 'bundle';
export type ProductStatus = 'active' | 'draft' | 'archived' | 'out_of_stock';
export type ProductPublicationStatus = 'published' | 'scheduled' | 'unpublished';
export type ProductCondition = 'new' | 'refurbished' | 'open_box';
export type ProductAvailability = 'in_stock' | 'limited_stock' | 'out_of_stock';
export type ProductSortOption =
  | 'relevance'
  | 'price_asc'
  | 'price_desc'
  | 'newest'
  | 'oldest'
  | 'rating'
  | 'popularity'
  | 'discount'
  | 'best_selling';

export interface ProductImageAsset {
  readonly id?: string;
  readonly url: string;
  readonly publicId: string;
  readonly alt: string;
  readonly caption?: string;
  readonly thumbnailUrl?: string;
  readonly storageKey?: string;
  readonly storageProvider?: 'local-dev' | 's3' | 'cloudinary';
  readonly width: number;
  readonly height: number;
  readonly order: number;
  readonly metadata?: {
    readonly format?: string;
    readonly bytes?: number;
  };
}

export interface ProductSpecification {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly group?: string;
}

export interface ProductVariant {
  readonly variantName?: string;
  readonly variantSku: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly priceOverride: number | null;
  readonly mrpOverride?: number | null;
  readonly images: readonly ProductImageAsset[];
  readonly inventoryId: string;
  readonly stockQuantity: number;
  readonly availability?: ProductAvailability;
  readonly isActive: boolean;
}

export interface ProductPricingPublic {
  readonly sellingPrice: number;
  readonly originalPrice: number;
  readonly discountPercentage: number;
  readonly discountType?: 'percentage' | 'fixed' | 'none';
  readonly discountValue?: number;
  readonly taxPercentage: number;
  readonly taxInclusive: boolean;
  readonly currency: string;
}

export interface ProductSeoMetadata {
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl?: string;
  readonly ogImage?: string;
}

export interface ProductEntityRef {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface PublicProductDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly brand: ProductEntityRef;
  readonly category: ProductEntityRef;
  readonly subcategory: ProductEntityRef | null;
  readonly productType: ProductType;
  readonly status: ProductStatus;
  readonly availability: ProductAvailability;
  readonly stockCount: number;
  readonly tags: readonly string[];
  readonly pricing: ProductPricingPublic;
  readonly mainImage: ProductImageAsset;
  readonly galleryImages: readonly ProductImageAsset[];
  readonly specifications: readonly ProductSpecification[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly variants: readonly ProductVariant[];
  readonly warrantyDetails: string;
  readonly warrantyDuration?: string;
  readonly returnPolicy: {
    readonly returnEligible: boolean;
    readonly returnWindowDays: number;
    readonly replacementEligible: boolean;
    readonly replacementWindowDays: number;
  };
  readonly returnPolicyDescription?: string;
  readonly modelNumber?: string;
  readonly barcode?: string;
  readonly countryOfOrigin: string;
  readonly manufacturer: {
    readonly name: string;
    readonly contactDetails: string;
  };
  readonly packageContents: readonly string[];
  readonly dimensions: {
    readonly lengthCm?: number;
    readonly widthCm?: number;
    readonly heightCm?: number;
    readonly weightGrams?: number;
  };
  readonly shippingInfo: {
    readonly freeShippingEligible: boolean;
    readonly estimatedDispatchDays: number;
    readonly shippingWeightGrams?: number;
    readonly shippingClass?: 'standard' | 'express' | 'heavy' | 'digital';
    readonly isFragile?: boolean;
    readonly requiresShipping?: boolean;
  };
  readonly seo?: ProductSeoMetadata;
  readonly safetyInfo: string;
  readonly condition: ProductCondition;
  readonly isFeatured: boolean;
  readonly isBestSeller: boolean;
  readonly isNewArrival: boolean;
  readonly isTrending: boolean;
  readonly isRecommended: boolean;
  readonly publishedAt: string;
  readonly rating: {
    readonly average: number;
    readonly count: number;
  };
  readonly popularityScore: number;
  readonly badge: string | null;
}

export interface ProductListQuery {
  readonly page: number;
  readonly limit: number;
  readonly skip: number;
  readonly sort: ProductSortOption;
  readonly category?: string;
  readonly subcategory?: string;
  readonly brand?: string;
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly availability?: ProductAvailability;
  readonly featured?: boolean;
  readonly discount?: boolean;
  readonly search?: string;
  readonly attributes: Readonly<Record<string, string>>;
}

export interface ProductListResult {
  readonly products: readonly PublicProductDto[];
  readonly pagination: PaginationMeta;
  readonly availableFilters?: {
    readonly attributes: readonly {
      readonly key: string;
      readonly values: readonly string[];
    }[];
  };
}
