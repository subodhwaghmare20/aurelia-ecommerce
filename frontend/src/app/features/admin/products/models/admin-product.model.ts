import type {
  CatalogImage,
  ProductAvailabilityFilter,
  ProductCondition,
  ProductSpecification,
  ProductVariant,
} from '../../../../core/models/catalog.model';

export type AdminProductSortOption =
  'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'name_asc' | 'name_desc';

export type ProductType = 'physical' | 'digital' | 'bundle';
export type ProductStatus = 'active' | 'draft' | 'archived' | 'out_of_stock';
export type ProductPublicationStatus = 'published' | 'scheduled' | 'unpublished';
export type ShippingClass = 'standard' | 'express' | 'heavy' | 'digital';
export type AdminProductStatusAction = 'publish' | 'unpublish' | 'archive' | 'draft' | 'activate';
export type BulkProductActionType = 'publish' | 'unpublish' | 'archive' | 'delete';

export interface AdminProductImageAsset extends CatalogImage {
  readonly id?: string;
  readonly caption?: string;
  readonly storageKey?: string;
  readonly storageProvider?: 'local-dev' | 's3';
  readonly metadata?: {
    readonly format?: string;
    readonly bytes?: number;
  };
}

export interface AdminProductVariant extends ProductVariant {
  readonly variantName?: string;
  readonly mrpOverride?: number | null;
  readonly availability?: ProductAvailabilityFilter;
}

export interface AdminProductPricing {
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

export interface AdminProductListItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly category: { readonly id: string; readonly name: string; readonly slug: string };
  readonly brand: { readonly id: string; readonly name: string; readonly slug: string };
  readonly pricing: AdminProductPricing;
  readonly mainImage: AdminProductImageAsset;
  readonly stockCount: number;
  readonly availability: ProductAvailabilityFilter;
  readonly status: ProductStatus;
  readonly publicationStatus: ProductPublicationStatus;
  readonly isFeatured: boolean;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminProductDetail extends AdminProductListItem {
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly subcategory: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly productType: ProductType;
  readonly modelNumber: string;
  readonly barcode: string;
  readonly tags: readonly string[];
  readonly searchKeywords: readonly string[];
  readonly galleryImages: readonly AdminProductImageAsset[];
  readonly specifications: readonly ProductSpecification[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly variants: readonly AdminProductVariant[];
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
  readonly manufacturer: { readonly name: string; readonly contactDetails: string };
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
    readonly shippingClass: ShippingClass;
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
  readonly seo: {
    readonly title: string;
    readonly description: string;
    readonly canonicalUrl?: string;
    readonly ogImage?: string;
  };
  readonly rating: { readonly average: number; readonly count: number };
  readonly popularityScore: number;
  readonly publishedAt: string;
  readonly archivedAt: string | null;
  readonly hasHistoricalOrders: boolean;
}

export interface AdminProductListQuery {
  readonly page?: number;
  readonly limit?: number;
  readonly sort?: AdminProductSortOption;
  readonly search?: string;
  readonly categoryId?: string;
  readonly brandId?: string;
  readonly status?: ProductStatus | '';
  readonly publicationStatus?: ProductPublicationStatus | '';
  readonly availability?: ProductAvailabilityFilter | '';
  readonly minPrice?: number | null;
  readonly maxPrice?: number | null;
  readonly createdFrom?: string;
  readonly createdTo?: string;
}

export interface AdminProductPagination {
  readonly currentPage: number;
  readonly totalPages: number;
  readonly totalProducts: number;
  readonly limit: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export interface AdminProductListResult {
  readonly products: readonly AdminProductListItem[];
  readonly pagination: AdminProductPagination;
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
  readonly manufacturer: { readonly name: string; readonly contactDetails: string };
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
    readonly costPrice?: number | null;
    readonly minimumSellingPrice?: number | null;
  };
  readonly stockCount: number;
  readonly availability: ProductAvailabilityFilter;
  readonly specifications: readonly ProductSpecification[];
  readonly variants: readonly AdminProductVariant[];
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
    readonly shippingClass: ShippingClass;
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
  readonly seo: {
    readonly title: string;
    readonly description: string;
    readonly canonicalUrl?: string;
    readonly ogImage?: string;
  };
  readonly status: ProductStatus;
  readonly publicationStatus: ProductPublicationStatus;
  readonly isFeatured: boolean;
  readonly isNewArrival: boolean;
  readonly isTrending: boolean;
  readonly isRecommended: boolean;
  readonly showOnHomepage: boolean;
  readonly displayPriority: number;
  readonly badge: string | null;
}

export interface DeleteProductOutcome {
  readonly productId: string;
  readonly outcome: 'deleted' | 'archived_for_order_integrity';
  readonly message: string;
  readonly cleanedImagesCount: number;
}

export interface QueuedLocalImage {
  readonly tempId: string;
  readonly file: File;
  readonly previewUrl: string;
  readonly alt: string;
  readonly caption: string;
}
