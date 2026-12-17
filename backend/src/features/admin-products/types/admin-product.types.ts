import type { PaginationMeta } from '../../../utils/pagination.util';
import type {
  ProductAvailability,
  ProductCondition,
  ProductEntityRef,
  ProductImageAsset,
  ProductPublicationStatus,
  ProductSeoMetadata,
  ProductSpecification,
  ProductStatus,
  ProductType,
  ProductVariant,
} from '../../../modules/products/types/product.types';

export type AdminProductSortOption =
  'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name_asc' | 'name_desc';

export type AdminProductStatusAction = 'publish' | 'unpublish' | 'archive' | 'draft' | 'activate';

export type BulkProductActionType = 'publish' | 'unpublish' | 'archive' | 'delete';

export interface AdminProductPricingDto {
  readonly sellingPrice: number;
  readonly originalPrice: number;
  readonly discountPercentage: number;
  readonly discountType: 'percentage' | 'fixed' | 'none';
  readonly discountValue: number;
  readonly taxPercentage: number;
  readonly taxInclusive: boolean;
  readonly currency: string;
  readonly costPrice?: number | null;
  readonly minimumSellingPrice?: number | null;
}

export interface AdminProductListItemDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly category: ProductEntityRef;
  readonly brand: ProductEntityRef;
  readonly pricing: AdminProductPricingDto;
  readonly mainImage: ProductImageAsset;
  readonly stockCount: number;
  readonly availability: ProductAvailability;
  readonly status: ProductStatus;
  readonly publicationStatus: ProductPublicationStatus;
  readonly isFeatured: boolean;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminProductDetailDto extends AdminProductListItemDto {
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly subcategory: ProductEntityRef | null;
  readonly productType: ProductType;
  readonly modelNumber: string;
  readonly barcode: string;
  readonly tags: readonly string[];
  readonly searchKeywords: readonly string[];
  readonly galleryImages: readonly ProductImageAsset[];
  readonly specifications: readonly ProductSpecification[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly variants: readonly ProductVariant[];
  readonly warrantyDetails: string;
  readonly warrantyDuration: string;
  readonly returnPolicy: {
    readonly returnEligible: boolean;
    readonly returnWindowDays: number;
    readonly replacementEligible: boolean;
    readonly replacementWindowDays: number;
  };
  readonly returnPolicyDescription: string;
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
    readonly shippingClass: 'standard' | 'express' | 'heavy' | 'digital';
    readonly isFragile: boolean;
    readonly requiresShipping: boolean;
  };
  readonly safetyInfo: string;
  readonly condition: ProductCondition;
  readonly isBestSeller: boolean;
  readonly isNewArrival: boolean;
  readonly isTrending: boolean;
  readonly isRecommended: boolean;
  readonly showOnHomepage: boolean;
  readonly displayPriority: number;
  readonly badge: string | null;
  readonly seo: ProductSeoMetadata;
  readonly rating: {
    readonly average: number;
    readonly count: number;
  };
  readonly popularityScore: number;
  readonly publishedAt: string;
  readonly archivedAt: string | null;
  readonly hasHistoricalOrders: boolean;
}

export interface AdminProductListQuery {
  readonly page: number;
  readonly limit: number;
  readonly skip: number;
  readonly sort: AdminProductSortOption;
  readonly search?: string;
  readonly categoryId?: string;
  readonly brandId?: string;
  readonly status?: ProductStatus;
  readonly publicationStatus?: ProductPublicationStatus;
  readonly availability?: ProductAvailability;
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly createdFrom?: Date;
  readonly createdTo?: Date;
}

export interface AdminProductListResult {
  readonly products: readonly AdminProductListItemDto[];
  readonly pagination: PaginationMeta;
  readonly canViewCostPrice: boolean;
}

export interface AdminProductWritePayload {
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly productType: ProductType;
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  readonly brandId: string;
  readonly modelNumber: string;
  readonly barcode: string;
  readonly countryOfOrigin: string;
  readonly manufacturer: {
    readonly name: string;
    readonly contactDetails: string;
  };
  readonly packageContents: readonly string[];
  readonly tags: readonly string[];
  readonly searchKeywords: readonly string[];
  readonly pricing: {
    readonly originalPrice: number;
    readonly sellingPrice: number;
    readonly discountType: 'percentage' | 'fixed' | 'none';
    readonly discountValue: number;
    readonly taxPercentage: number;
    readonly taxInclusive: boolean;
    readonly currency: string;
    readonly costPrice?: number;
    readonly minimumSellingPrice?: number;
  };
  readonly stockCount?: number;
  readonly availability?: ProductAvailability;
  readonly specifications: readonly ProductSpecification[];
  readonly variants: readonly ProductVariant[];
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
    readonly shippingClass: 'standard' | 'express' | 'heavy' | 'digital';
    readonly isFragile: boolean;
    readonly requiresShipping: boolean;
  };
  readonly warrantyDetails: string;
  readonly warrantyDuration: string;
  readonly returnPolicy: {
    readonly returnEligible: boolean;
    readonly returnWindowDays: number;
    readonly replacementEligible: boolean;
    readonly replacementWindowDays: number;
  };
  readonly returnPolicyDescription: string;
  readonly safetyInfo: string;
  readonly condition: ProductCondition;
  readonly seo: ProductSeoMetadata;
  readonly status: ProductStatus;
  readonly publicationStatus: ProductPublicationStatus;
  readonly isFeatured: boolean;
  readonly isNewArrival: boolean;
  readonly isBestSeller: boolean;
  readonly isTrending: boolean;
  readonly isRecommended: boolean;
  readonly showOnHomepage: boolean;
  readonly displayPriority: number;
  readonly badge: string | null;
  readonly mainImage?: ProductImageAsset;
  readonly galleryImages?: readonly ProductImageAsset[];
}

export interface DuplicateProductInput {
  readonly sku?: string;
  readonly slug?: string;
  readonly name?: string;
  readonly copyImages: boolean;
}

export interface BulkProductActionInput {
  readonly productIds: readonly string[];
  readonly action: BulkProductActionType;
}

export interface DeleteProductOutcomeDto {
  readonly productId: string;
  readonly outcome: 'deleted' | 'archived_for_order_integrity';
  readonly message: string;
  readonly cleanedImagesCount: number;
}
