import mongoose, { type SortOrder, type Types } from 'mongoose';
import { brandRepository } from '../../brands/repositories/brand.repository';
import { categoryRepository } from '../../categories/repositories/category.repository';
import { ProductModel } from '../models/product.model';
import type {
  ProductAvailability,
  ProductCondition,
  ProductEntityRef,
  ProductImageAsset,
  ProductListQuery,
  ProductListResult,
  ProductSortOption,
  ProductSpecification,
  ProductStatus,
  ProductType,
  PublicProductDto,
} from '../types/product.types';
import { buildPaginationMeta } from '../../../utils/pagination.util';

const PUBLIC_PROJECTION = '-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata';

interface PopulatedRef {
  _id: Types.ObjectId;
  name: string;
  slug: string;
}

interface LeanVariant {
  variantName?: string;
  variantSku: string;
  attributes?: Map<string, string> | Record<string, string>;
  priceOverride: number | null;
  mrpOverride?: number | null;
  images?: ProductImageAsset[];
  inventoryId: string;
  stockQuantity: number;
  availability?: ProductAvailability;
  isActive: boolean;
}

export interface LeanProductRecord {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  sku: string;
  shortDescription: string;
  fullDescription: string;
  brand: PopulatedRef | Types.ObjectId;
  category: PopulatedRef | Types.ObjectId;
  subcategory: PopulatedRef | Types.ObjectId | null;
  productType: ProductType;
  status: ProductStatus;
  availability: ProductAvailability;
  stockCount: number;
  tags?: string[];
  pricing: {
    sellingPrice: number;
    originalPrice: number;
    discountPercentage: number;
    discountType?: 'percentage' | 'fixed' | 'none';
    discountValue?: number;
    taxPercentage: number;
    taxInclusive: boolean;
    currency: string;
  };
  mainImage: ProductImageAsset;
  galleryImages?: ProductImageAsset[];
  specifications?: ProductSpecification[];
  attributes?: Map<string, string> | Record<string, string>;
  variants?: LeanVariant[];
  warrantyDetails: string;
  warrantyDuration?: string;
  returnPolicy: {
    returnEligible: boolean;
    returnWindowDays: number;
    replacementEligible: boolean;
    replacementWindowDays: number;
  };
  returnPolicyDescription?: string;
  modelNumber?: string;
  barcode?: string;
  countryOfOrigin: string;
  manufacturer: {
    name: string;
    contactDetails: string;
  };
  packageContents?: string[];
  dimensions?: {
    lengthCm?: number;
    widthCm?: number;
    heightCm?: number;
    weightGrams?: number;
  };
  shippingInfo: {
    freeShippingEligible: boolean;
    estimatedDispatchDays: number;
    shippingWeightGrams?: number;
    shippingClass?: 'standard' | 'express' | 'heavy' | 'digital';
    isFragile?: boolean;
    requiresShipping?: boolean;
  };
  seo?: {
    title: string;
    description: string;
    canonicalUrl?: string;
    ogImage?: string;
  };
  safetyInfo?: string;
  condition: ProductCondition;
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isTrending: boolean;
  isRecommended: boolean;
  publishedAt: Date | string;
  rating: {
    average: number;
    count: number;
  };
  popularityScore: number;
  badge?: string | null;
}

type LeanProduct = LeanProductRecord;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toStringRecord(
  input: Map<string, string> | Record<string, string> | undefined,
): Record<string, string> {
  if (!input) {
    return {};
  }
  if (input instanceof Map) {
    return Object.fromEntries(input.entries());
  }
  return { ...input };
}

function toEntityRef(
  ref: PopulatedRef | Types.ObjectId | null | undefined,
): ProductEntityRef | null {
  if (!ref) {
    return null;
  }
  if (typeof ref === 'object' && 'name' in ref && 'slug' in ref) {
    return {
      id: String(ref._id),
      name: ref.name,
      slug: ref.slug,
    };
  }
  return {
    id: String(ref),
    name: '',
    slug: '',
  };
}

export function mapProductToPublicDto(doc: LeanProduct): PublicProductDto {
  const brandRef = toEntityRef(doc.brand) ?? { id: '', name: 'Unknown', slug: 'unknown' };
  const categoryRef = toEntityRef(doc.category) ?? { id: '', name: 'General', slug: 'general' };
  const subcategoryRef = toEntityRef(doc.subcategory);

  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    sku: doc.sku,
    shortDescription: doc.shortDescription,
    fullDescription: doc.fullDescription,
    brand: brandRef,
    category: categoryRef,
    subcategory: subcategoryRef,
    productType: doc.productType,
    status: doc.status,
    availability: doc.availability,
    stockCount: doc.stockCount,
    tags: doc.tags ?? [],
    pricing: {
      sellingPrice: doc.pricing.sellingPrice,
      originalPrice: doc.pricing.originalPrice,
      discountPercentage: doc.pricing.discountPercentage,
      discountType: doc.pricing.discountType ?? 'none',
      discountValue: doc.pricing.discountValue ?? 0,
      taxPercentage: doc.pricing.taxPercentage,
      taxInclusive: doc.pricing.taxInclusive,
      currency: doc.pricing.currency,
    },
    mainImage: doc.mainImage,
    galleryImages: doc.galleryImages ?? [],
    specifications: doc.specifications ?? [],
    attributes: toStringRecord(doc.attributes),
    variants: (doc.variants ?? []).map((variant) => ({
      variantName: variant.variantName ?? '',
      variantSku: variant.variantSku,
      attributes: toStringRecord(variant.attributes),
      priceOverride: variant.priceOverride ?? null,
      mrpOverride: variant.mrpOverride ?? null,
      images: variant.images ?? [],
      inventoryId: variant.inventoryId,
      stockQuantity: variant.stockQuantity,
      availability:
        variant.availability ?? (variant.stockQuantity > 0 ? 'in_stock' : 'out_of_stock'),
      isActive: variant.isActive,
    })),
    warrantyDetails: doc.warrantyDetails,
    warrantyDuration: doc.warrantyDuration ?? '',
    returnPolicy: doc.returnPolicy,
    returnPolicyDescription: doc.returnPolicyDescription ?? '',
    modelNumber: doc.modelNumber ?? '',
    barcode: doc.barcode ?? '',
    countryOfOrigin: doc.countryOfOrigin,
    manufacturer: doc.manufacturer,
    packageContents: doc.packageContents ?? [],
    dimensions: doc.dimensions ?? {},
    shippingInfo: doc.shippingInfo,
    seo: doc.seo,
    safetyInfo: doc.safetyInfo ?? '',
    condition: doc.condition,
    isFeatured: doc.isFeatured,
    isBestSeller: doc.isBestSeller,
    isNewArrival: doc.isNewArrival,
    isTrending: doc.isTrending,
    isRecommended: doc.isRecommended,
    publishedAt: new Date(doc.publishedAt).toISOString(),
    rating: doc.rating,
    popularityScore: doc.popularityScore,
    badge: doc.badge ?? null,
  };
}

function resolveSortOrder(sort: ProductSortOption): Record<string, SortOrder> {
  switch (sort) {
    case 'price_asc':
      return { 'pricing.sellingPrice': 1, _id: 1 };
    case 'price_desc':
      return { 'pricing.sellingPrice': -1, _id: -1 };
    case 'newest':
      return { publishedAt: -1, createdAt: -1 };
    case 'oldest':
      return { publishedAt: 1, createdAt: 1 };
    case 'rating':
      return { 'rating.average': -1, 'rating.count': -1 };
    case 'discount':
      return { 'pricing.discountPercentage': -1, popularityScore: -1 };
    case 'best_selling':
      return { isBestSeller: -1, popularityScore: -1 };
    case 'relevance':
    case 'popularity':
    default:
      return { popularityScore: -1, 'rating.average': -1 };
  }
}

export class ProductRepository {
  private async resolveCategoryFilterIds(
    identifier: string,
  ): Promise<readonly Types.ObjectId[] | null> {
    const trimmed = identifier.trim();
    if (mongoose.isValidObjectId(trimmed)) {
      const id = new mongoose.Types.ObjectId(trimmed);
      const childIds = await categoryRepository.findChildIds(id);
      return [id, ...childIds];
    }

    const cat = await categoryRepository.findActiveBySlug(trimmed);
    if (!cat) {
      return [];
    }

    const rootId = new mongoose.Types.ObjectId(cat.id);
    const childIds = cat.subcategories.map((sub) => new mongoose.Types.ObjectId(sub.id));
    return [rootId, ...childIds];
  }

  private async resolveBrandFilterId(identifier: string): Promise<Types.ObjectId | null> {
    const trimmed = identifier.trim();
    if (mongoose.isValidObjectId(trimmed)) {
      return new mongoose.Types.ObjectId(trimmed);
    }

    const brand = await brandRepository.findActiveBySlug(trimmed);
    return brand ? new mongoose.Types.ObjectId(brand.id) : null;
  }

  public async findPaginated(query: ProductListQuery): Promise<ProductListResult> {
    const conditions: Record<string, unknown>[] = [
      { status: { $in: ['active', 'out_of_stock'] } },
      { publicationStatus: 'published' },
    ];

    if (query.category) {
      const categoryIds = await this.resolveCategoryFilterIds(query.category);
      if (!categoryIds || categoryIds.length === 0) {
        return {
          products: [],
          pagination: buildPaginationMeta(query.page, query.limit, 0),
          availableFilters: { attributes: [] },
        };
      }
      conditions.push({
        $or: [{ category: { $in: categoryIds } }, { subcategory: { $in: categoryIds } }],
      });
    }

    if (query.subcategory) {
      const subIds = await this.resolveCategoryFilterIds(query.subcategory);
      if (!subIds || subIds.length === 0) {
        return {
          products: [],
          pagination: buildPaginationMeta(query.page, query.limit, 0),
          availableFilters: { attributes: [] },
        };
      }
      conditions.push({
        $or: [{ subcategory: { $in: subIds } }, { category: { $in: subIds } }],
      });
    }

    if (query.brand) {
      const brandId = await this.resolveBrandFilterId(query.brand);
      if (!brandId) {
        return {
          products: [],
          pagination: buildPaginationMeta(query.page, query.limit, 0),
          availableFilters: { attributes: [] },
        };
      }
      conditions.push({ brand: brandId });
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const priceRange: Record<string, number> = {};
      if (query.minPrice !== undefined) {
        priceRange['$gte'] = query.minPrice;
      }
      if (query.maxPrice !== undefined) {
        priceRange['$lte'] = query.maxPrice;
      }
      conditions.push({ 'pricing.sellingPrice': priceRange });
    }

    if (query.availability) {
      conditions.push({ availability: query.availability });
    }

    if (query.featured !== undefined) {
      conditions.push({ isFeatured: query.featured });
    }

    if (query.discount === true) {
      conditions.push({ 'pricing.discountPercentage': { $gt: 0 } });
    } else if (query.discount === false) {
      conditions.push({ 'pricing.discountPercentage': 0 });
    }

    for (const [attrKey, attrValue] of Object.entries(query.attributes)) {
      conditions.push({
        [`attributes.${attrKey}`]: new RegExp(`^${escapeRegex(attrValue)}$`, 'i'),
      });
    }

    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      const matchingBrandIds = await brandRepository.findMatchingBrandIdsByName(pattern);

      const searchOr: Record<string, unknown>[] = [
        { name: pattern },
        { sku: pattern },
        { shortDescription: pattern },
        { tags: pattern },
        { searchKeywords: pattern },
      ];

      if (matchingBrandIds.length > 0) {
        searchOr.push({ brand: { $in: matchingBrandIds } });
      }

      conditions.push({ $or: searchOr });
    }

    const filter = { $and: conditions };
    const sortOrder = resolveSortOrder(query.sort);

    const [docs, totalProducts] = await Promise.all([
      ProductModel.find(filter)
        .select(PUBLIC_PROJECTION)
        .populate('brand', 'name slug')
        .populate('category', 'name slug')
        .populate('subcategory', 'name slug')
        .sort(sortOrder)
        .skip(query.skip)
        .limit(query.limit)
        .lean(),
      ProductModel.countDocuments(filter),
    ]);

    const products = (docs as unknown as LeanProduct[]).map(mapProductToPublicDto);
    const attributeFacetMap = new Map<string, Set<string>>();

    for (const product of products) {
      for (const [key, val] of Object.entries(product.attributes)) {
        const set = attributeFacetMap.get(key) ?? new Set<string>();
        set.add(val);
        attributeFacetMap.set(key, set);
      }
    }

    const attributeFacets = Array.from(attributeFacetMap.entries())
      .slice(0, 5)
      .map(([key, values]) => ({
        key,
        values: Array.from(values).sort(),
      }));

    return {
      products,
      pagination: buildPaginationMeta(query.page, query.limit, totalProducts),
      availableFilters: {
        attributes: attributeFacets,
      },
    };
  }

  public async findPublicById(id: Types.ObjectId): Promise<PublicProductDto | null> {
    const doc = (await ProductModel.findOne({
      _id: id,
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean()) as unknown as LeanProduct | null;

    return doc ? mapProductToPublicDto(doc) : null;
  }

  public async findPublicBySlug(slug: string): Promise<PublicProductDto | null> {
    const doc = (await ProductModel.findOne({
      slug: slug.trim().toLowerCase(),
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean()) as unknown as LeanProduct | null;

    return doc ? mapProductToPublicDto(doc) : null;
  }

  public async findByMerchandisingFlag(
    flag: 'isFeatured' | 'isTrending' | 'isBestSeller' | 'isNewArrival',
    limit: number,
  ): Promise<readonly PublicProductDto[]> {
    const sort: Record<string, SortOrder> =
      flag === 'isNewArrival'
        ? { publishedAt: -1, createdAt: -1 }
        : { popularityScore: -1, 'rating.average': -1 };

    const docs = (await ProductModel.find({
      status: 'active',
      publicationStatus: 'published',
      showOnHomepage: { $ne: false },
      [flag]: true,
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .sort(sort)
      .limit(limit)
      .lean()) as unknown as LeanProduct[];

    return docs.map(mapProductToPublicDto);
  }

  public async findRelatedProducts(
    productId: Types.ObjectId,
    limit: number,
  ): Promise<readonly PublicProductDto[] | null> {
    const baseProduct = await ProductModel.findOne({
      _id: productId,
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select('category subcategory brand tags')
      .lean();

    if (!baseProduct) {
      return null;
    }

    const orClauses: Record<string, unknown>[] = [
      { category: baseProduct.category },
      ...(baseProduct.subcategory ? [{ subcategory: baseProduct.subcategory }] : []),
      { brand: baseProduct.brand },
    ];

    if (baseProduct.tags && baseProduct.tags.length > 0) {
      orClauses.push({ tags: { $in: baseProduct.tags } });
    }

    const docs = (await ProductModel.find({
      _id: { $ne: productId },
      status: 'active',
      publicationStatus: 'published',
      $or: orClauses,
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .sort({ popularityScore: -1, 'rating.average': -1 })
      .limit(limit)
      .lean()) as unknown as LeanProduct[];

    return docs.map(mapProductToPublicDto);
  }
}

export const productRepository = new ProductRepository();
