import type { ProductOfferSummary } from '../../features/promotions/models/promotion.models';
import type { ProductItem } from '../../shared/models/product.model';

export type ProductSortOption =
  'popularity' | 'price_asc' | 'price_desc' | 'newest' | 'oldest' | 'rating';

export type ProductAvailabilityFilter = 'in_stock' | 'limited_stock' | 'out_of_stock';
export type ProductCondition = 'new' | 'refurbished' | 'open_box';

export interface CatalogImage {
  readonly url: string;
  readonly publicId?: string;
  readonly alt: string;
  readonly thumbnailUrl?: string;
  readonly width?: number;
  readonly height?: number;
  readonly order?: number;
}

export interface ProductSpecification {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly group?: string;
}

export interface ProductVariant {
  readonly variantSku: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly priceOverride: number | null;
  readonly images: readonly CatalogImage[];
  readonly inventoryId?: string;
  readonly stockQuantity: number;
  readonly isActive: boolean;
}

export interface ApiCategory {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly image: CatalogImage;
  readonly parentCategoryId: string | null;
  readonly status: 'active' | 'inactive';
  readonly displayOrder: number;
  readonly seo: {
    readonly title: string;
    readonly description: string;
  };
  readonly subcategories: readonly ApiCategory[];
}

export interface ApiBrand {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly logoUrl: string;
  readonly website: string;
  readonly countryOfOrigin: string;
  readonly status: 'active' | 'inactive';
  readonly displayOrder: number;
  readonly seo: {
    readonly title: string;
    readonly description: string;
  };
}

export interface ApiProduct {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly sku: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
  readonly brand: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  };
  readonly category: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  };
  readonly subcategory: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly productType?: 'physical' | 'digital' | 'bundle';
  readonly status?: 'active' | 'draft' | 'archived' | 'out_of_stock';
  readonly availability: ProductAvailabilityFilter;
  readonly stockCount: number;
  readonly lowStockThreshold?: number;
  readonly tags?: readonly string[];
  readonly pricing: {
    readonly sellingPrice: number;
    readonly originalPrice: number;
    readonly discountPercentage: number;
    readonly taxPercentage: number;
    readonly taxInclusive: boolean;
    readonly currency: string;
  };
  readonly mainImage: CatalogImage;
  readonly galleryImages: readonly CatalogImage[];
  readonly activeOffers?: readonly ProductOfferSummary[];
  readonly specifications?: readonly ProductSpecification[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly variants?: readonly ProductVariant[];
  readonly warrantyDetails?: string;
  readonly returnPolicy?: {
    readonly returnEligible: boolean;
    readonly returnWindowDays: number;
    readonly replacementEligible: boolean;
    readonly replacementWindowDays: number;
  };
  readonly countryOfOrigin?: string;
  readonly manufacturer?: {
    readonly name: string;
    readonly contactDetails: string;
  };
  readonly packageContents?: readonly string[];
  readonly dimensions?: {
    readonly lengthCm?: number;
    readonly widthCm?: number;
    readonly heightCm?: number;
    readonly weightGrams?: number;
  };
  readonly shippingInfo?: {
    readonly freeShippingEligible: boolean;
    readonly estimatedDispatchDays: number;
    readonly shippingWeightGrams?: number;
    readonly shippingClass?: 'standard' | 'express' | 'heavy' | 'digital';
    readonly isFragile?: boolean;
    readonly requiresShipping?: boolean;
  };
  readonly seo?: {
    readonly title: string;
    readonly description: string;
    readonly canonicalUrl?: string;
    readonly ogImage?: string;
  };
  readonly safetyInfo?: string;
  readonly condition?: ProductCondition;
  readonly isFeatured: boolean;
  readonly isBestSeller: boolean;
  readonly isNewArrival: boolean;
  readonly isTrending: boolean;
  readonly publishedAt?: string;
  readonly rating: {
    readonly average: number;
    readonly count: number;
  };
  readonly badge: string | null;
}

export interface PaginationMeta {
  readonly currentPage: number;
  readonly totalPages: number;
  readonly totalProducts: number;
  readonly limit: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export interface AttributeFacet {
  readonly key: string;
  readonly values: readonly string[];
}

export interface ProductListData {
  readonly products: readonly ApiProduct[];
  readonly pagination: PaginationMeta;
  readonly availableFilters?: {
    readonly attributes: readonly AttributeFacet[];
  };
}

export interface ProductFilterParams {
  readonly page?: number;
  readonly limit?: number;
  readonly sort?: ProductSortOption;
  readonly category?: string;
  readonly subcategory?: string;
  readonly brand?: string;
  readonly minPrice?: number;
  readonly maxPrice?: number;
  readonly availability?: ProductAvailabilityFilter;
  readonly featured?: boolean;
  readonly discount?: boolean;
  readonly search?: string;
  readonly attributes?: Readonly<Record<string, string>>;
}

export function mapApiProductToCardItem(product: ApiProduct): ProductItem {
  const availabilityLabel =
    product.availability === 'in_stock'
      ? 'In Stock'
      : product.availability === 'limited_stock'
        ? 'Limited Stock'
        : 'Out of Stock';

  const badgeTone = product.isTrending
    ? 'trending'
    : product.isBestSeller
      ? 'bestseller'
      : product.isFeatured
        ? 'featured'
        : 'deal';

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand.name,
    image: product.mainImage.url || '/images/products/headphones.svg',
    currentPrice: product.pricing.sellingPrice,
    originalPrice: product.pricing.originalPrice,
    discountPercentage: product.pricing.discountPercentage,
    rating: product.rating.average,
    reviewCount: product.rating.count,
    badge: product.badge ?? product.activeOffers?.[0]?.badgeText ?? undefined,
    promoOfferLabel: product.activeOffers?.[0]?.badgeText ?? undefined,
    badgeTone,
    availability: availabilityLabel,
    category: product.subcategory?.name ?? product.category.name,
  };
}
