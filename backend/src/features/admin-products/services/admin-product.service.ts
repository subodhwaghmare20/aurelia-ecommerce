import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose, { type SortOrder, type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import {
  ProductModel,
  type IProductDocument,
} from '../../../modules/products/models/product.model';
import type {
  ProductEntityRef,
  ProductImageAsset,
  ProductVariant,
} from '../../../modules/products/types/product.types';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { buildPaginationMeta } from '../../../utils/pagination.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { OrderModel } from '../../orders/models/order.model';
import { DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL } from '../config/product-admin-rules.config';
import type {
  AdminProductDetailDto,
  AdminProductListItemDto,
  AdminProductListQuery,
  AdminProductListResult,
  AdminProductStatusAction,
  AdminProductWritePayload,
  BulkProductActionInput,
  DeleteProductOutcomeDto,
  DuplicateProductInput,
} from '../types/admin-product.types';
import { slugifyProductName } from '../validators/admin-product.validator';

function hasCostPricePermission(actor: AuthorizedSubject): boolean {
  return (
    actor.permissions.includes('products:cost_price:read') ||
    actor.permissions.includes('products:manage') ||
    actor.permissions.includes('products:update')
  );
}

function hasPublishPermission(actor: AuthorizedSubject): boolean {
  return (
    actor.permissions.includes('products:publish') || actor.permissions.includes('products:manage')
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveAdminSort(sort: AdminProductListQuery['sort']): Record<string, SortOrder> {
  switch (sort) {
    case 'oldest':
      return { createdAt: 1, _id: 1 };
    case 'price_asc':
      return { 'pricing.sellingPrice': 1, _id: 1 };
    case 'price_desc':
      return { 'pricing.sellingPrice': -1, _id: -1 };
    case 'name_asc':
      return { name: 1, _id: 1 };
    case 'name_desc':
      return { name: -1, _id: -1 };
    case 'newest':
    default:
      return { createdAt: -1, _id: -1 };
  }
}

function toEntityRef(raw: unknown): ProductEntityRef | null {
  if (!raw) {
    return null;
  }
  if (typeof raw === 'object' && raw !== null && 'name' in raw && 'slug' in raw) {
    const obj = raw as { _id: Types.ObjectId; name: string; slug: string };
    return {
      id: String(obj._id),
      name: obj.name,
      slug: obj.slug,
    };
  }
  return {
    id: raw instanceof mongoose.Types.ObjectId ? raw.toString() : '',
    name: '',
    slug: '',
  };
}

function toAttributesRecord(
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

function mapDocToAdminListItem(
  doc: IProductDocument,
  includeCostPrice: boolean,
): AdminProductListItemDto {
  const brandRef = toEntityRef(doc.brand) ?? { id: '', name: 'Unbranded', slug: '' };
  const categoryRef = toEntityRef(doc.category) ?? { id: '', name: 'Uncategorized', slug: '' };

  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    sku: doc.sku,
    category: categoryRef,
    brand: brandRef,
    pricing: {
      sellingPrice: doc.pricing.sellingPrice,
      originalPrice: doc.pricing.originalPrice,
      discountPercentage: doc.pricing.discountPercentage,
      discountType: doc.pricing.discountType ?? 'none',
      discountValue: doc.pricing.discountValue ?? 0,
      taxPercentage: doc.pricing.taxPercentage,
      taxInclusive: doc.pricing.taxInclusive,
      currency: doc.pricing.currency,
      ...(includeCostPrice
        ? {
            costPrice: doc.pricing.costPrice ?? null,
            minimumSellingPrice: doc.pricing.minimumSellingPrice ?? null,
          }
        : {}),
    },
    mainImage: doc.mainImage,
    stockCount: doc.stockCount,
    availability: doc.availability,
    status: doc.status,
    publicationStatus: doc.publicationStatus,
    isFeatured: doc.isFeatured,
    isArchived: Boolean(doc.isArchived || doc.status === 'archived'),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapDocToAdminDetail(
  doc: IProductDocument,
  includeCostPrice: boolean,
  hasHistoricalOrders: boolean,
): AdminProductDetailDto {
  const base = mapDocToAdminListItem(doc, includeCostPrice);
  return {
    ...base,
    shortDescription: doc.shortDescription,
    fullDescription: doc.fullDescription,
    subcategory: toEntityRef(doc.subcategory),
    productType: doc.productType,
    modelNumber: doc.modelNumber ?? '',
    barcode: doc.barcode ?? '',
    tags: doc.tags ?? [],
    searchKeywords: doc.searchKeywords ?? [],
    galleryImages: doc.galleryImages ?? [],
    specifications: doc.specifications ?? [],
    attributes: toAttributesRecord(doc.attributes),
    variants: (doc.variants ?? []).map((v) => ({
      variantName: v.variantName ?? '',
      variantSku: v.variantSku,
      attributes: toAttributesRecord(v.attributes),
      priceOverride: v.priceOverride ?? null,
      mrpOverride: v.mrpOverride ?? null,
      images: v.images ?? [],
      inventoryId: v.inventoryId,
      stockQuantity: v.stockQuantity,
      availability: v.availability ?? (v.stockQuantity > 0 ? 'in_stock' : 'out_of_stock'),
      isActive: v.isActive,
    })),
    warrantyDetails: doc.warrantyDetails,
    warrantyDuration: doc.warrantyDuration ?? '1 Year',
    returnPolicy: doc.returnPolicy,
    returnPolicyDescription: doc.returnPolicyDescription ?? '',
    countryOfOrigin: doc.countryOfOrigin,
    manufacturer: doc.manufacturer ?? { name: '', contactDetails: '' },
    packageContents: doc.packageContents ?? [],
    dimensions: doc.dimensions ?? {},
    shippingInfo: {
      freeShippingEligible: doc.shippingInfo?.freeShippingEligible ?? true,
      estimatedDispatchDays: doc.shippingInfo?.estimatedDispatchDays ?? 2,
      shippingWeightGrams: doc.shippingInfo?.shippingWeightGrams,
      shippingClass: doc.shippingInfo?.shippingClass ?? 'standard',
      isFragile: doc.shippingInfo?.isFragile ?? false,
      requiresShipping: doc.shippingInfo?.requiresShipping ?? true,
    },
    safetyInfo: doc.safetyInfo ?? '',
    condition: doc.condition,
    isBestSeller: doc.isBestSeller,
    isNewArrival: doc.isNewArrival,
    isTrending: doc.isTrending,
    isRecommended: doc.isRecommended,
    showOnHomepage: doc.showOnHomepage ?? true,
    displayPriority: doc.displayPriority ?? 0,
    badge: doc.badge ?? null,
    seo: {
      title: doc.seo?.title ?? `${doc.name} | Buy Online`,
      description: doc.seo?.description ?? doc.shortDescription,
      canonicalUrl: doc.seo?.canonicalUrl ?? `/products/${doc.slug}`,
      ogImage: doc.seo?.ogImage ?? doc.mainImage.url,
    },
    rating: doc.rating,
    popularityScore: doc.popularityScore,
    publishedAt: new Date(doc.publishedAt).toISOString(),
    archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
    hasHistoricalOrders,
  };
}

export class AdminProductService {
  private readonly duplicateIdempotencyStore = new Map<
    string,
    { readonly productId: string; readonly expiresAt: number }
  >();

  private invalidateCatalogAnalyticsCache(): void {
    analyticsCache.clear();
    publicCatalogCache.invalidateProducts();
  }

  private async verifyReferencesExist(input: {
    readonly categoryId: string;
    readonly subcategoryId: string | null;
    readonly brandId: string;
  }): Promise<void> {
    const [category, brand, subcategory] = await Promise.all([
      CategoryModel.exists({ _id: input.categoryId }),
      BrandModel.exists({ _id: input.brandId }),
      input.subcategoryId
        ? CategoryModel.exists({ _id: input.subcategoryId })
        : Promise.resolve(true),
    ]);

    if (!category) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Selected category does not exist.', [
        { field: 'categoryId', message: 'Invalid category reference' },
      ]);
    }
    if (!brand) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Selected brand does not exist.', [
        { field: 'brandId', message: 'Invalid brand reference' },
      ]);
    }
    if (input.subcategoryId && !subcategory) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Selected subcategory does not exist.', [
        { field: 'subcategoryId', message: 'Invalid subcategory reference' },
      ]);
    }
  }

  private async verifyUniqueness(input: {
    readonly excludeId?: Types.ObjectId;
    readonly sku: string;
    readonly slug: string;
    readonly variants: readonly ProductVariant[];
  }): Promise<void> {
    const filterBase = input.excludeId ? { _id: { $ne: input.excludeId } } : {};

    const [skuClash, slugClash] = await Promise.all([
      ProductModel.exists({ ...filterBase, sku: input.sku }),
      ProductModel.exists({ ...filterBase, slug: input.slug }),
    ]);

    if (skuClash) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Product SKU "${input.sku}" is already in use.`, [
        { field: 'sku', message: 'SKU must be unique across all products' },
      ]);
    }
    if (slugClash) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Product slug "${input.slug}" is already in use.`, [
        { field: 'slug', message: 'Slug must be unique across all products' },
      ]);
    }

    if (input.variants.length > 0) {
      const variantSkus = input.variants.map((v) => v.variantSku);
      if (variantSkus.includes(input.sku)) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Variant SKU cannot match parent product SKU.',
          [{ field: 'variants', message: 'Variant SKU must differ from parent SKU' }],
        );
      }
      const existingVariant = await ProductModel.exists({
        ...filterBase,
        'variants.variantSku': { $in: variantSkus },
      });
      if (existingVariant) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'One or more variant SKUs already exist on another product.',
          [{ field: 'variants', message: 'Variant SKU must be unique across catalog' }],
        );
      }
    }
  }

  public async listProducts(
    query: AdminProductListQuery,
    actor: AuthorizedSubject,
  ): Promise<AdminProductListResult> {
    const includeCostPrice = hasCostPricePermission(actor);
    const conditions: Record<string, unknown>[] = [];

    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      conditions.push({ $or: [{ name: rx }, { sku: rx }, { slug: rx }] });
    }
    if (query.categoryId) {
      conditions.push({
        $or: [
          { category: new mongoose.Types.ObjectId(query.categoryId) },
          { subcategory: new mongoose.Types.ObjectId(query.categoryId) },
        ],
      });
    }
    if (query.brandId) {
      conditions.push({ brand: new mongoose.Types.ObjectId(query.brandId) });
    }
    if (query.status) {
      conditions.push({ status: query.status });
    }
    if (query.publicationStatus) {
      conditions.push({ publicationStatus: query.publicationStatus });
    }
    if (query.availability) {
      conditions.push({ availability: query.availability });
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const priceCond: Record<string, number> = {};
      if (query.minPrice !== undefined) priceCond['$gte'] = query.minPrice;
      if (query.maxPrice !== undefined) priceCond['$lte'] = query.maxPrice;
      conditions.push({ 'pricing.sellingPrice': priceCond });
    }
    if (query.createdFrom || query.createdTo) {
      const dateCond: Record<string, Date> = {};
      if (query.createdFrom) dateCond['$gte'] = query.createdFrom;
      if (query.createdTo) dateCond['$lte'] = query.createdTo;
      conditions.push({ createdAt: dateCond });
    }

    const filter = conditions.length > 0 ? { $and: conditions } : {};
    const dbQuery = ProductModel.find(filter)
      .populate('category', 'name slug')
      .populate('brand', 'name slug')
      .sort(resolveAdminSort(query.sort))
      .skip(query.skip)
      .limit(query.limit);

    if (includeCostPrice) {
      dbQuery.select('+pricing.costPrice +pricing.minimumSellingPrice');
    }

    const [docs, total] = await Promise.all([
      dbQuery.exec(),
      ProductModel.countDocuments(filter).exec(),
    ]);

    return {
      products: docs.map((d) => mapDocToAdminListItem(d, includeCostPrice)),
      pagination: buildPaginationMeta(query.page, query.limit, total),
      canViewCostPrice: includeCostPrice,
    };
  }

  public async getProductById(
    rawProductId: string,
    actor: AuthorizedSubject,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const includeCostPrice = hasCostPricePermission(actor);

    const dbQuery = ProductModel.findById(id)
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .populate('brand', 'name slug');
    if (includeCostPrice) {
      dbQuery.select('+pricing.costPrice +pricing.minimumSellingPrice');
    }

    const [doc, hasOrders] = await Promise.all([
      dbQuery.exec(),
      OrderModel.exists({ 'items.product': id }),
    ]);

    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    return mapDocToAdminDetail(doc, includeCostPrice, Boolean(hasOrders));
  }

  public async createProduct(
    payload: AdminProductWritePayload,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    if (payload.publicationStatus === 'published' && !hasPublishPermission(actor)) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Publishing products immediately requires products:publish permission.',
      );
    }

    await Promise.all([
      this.verifyReferencesExist({
        categoryId: payload.categoryId,
        subcategoryId: payload.subcategoryId,
        brandId: payload.brandId,
      }),
      this.verifyUniqueness({
        sku: payload.sku,
        slug: payload.slug,
        variants: payload.variants,
      }),
    ]);

    const mainImage: ProductImageAsset = payload.mainImage ?? {
      id: 'placeholder-draft',
      url: DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL,
      publicId: 'placeholder-draft',
      alt: payload.name,
      caption: '',
      width: 400,
      height: 400,
      order: 0,
    };

    if (
      payload.publicationStatus === 'published' &&
      mainImage.url === DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'At least one product image is required before publishing.',
        [{ field: 'mainImage', message: 'Upload a product image or save as draft first' }],
      );
    }

    const derivedStock = payload.stockCount ?? 0;
    const derivedAvailability =
      payload.availability ??
      (derivedStock === 0 ? 'out_of_stock' : derivedStock <= 5 ? 'limited_stock' : 'in_stock');

    const created = await ProductModel.create({
      name: payload.name,
      slug: payload.slug,
      sku: payload.sku,
      shortDescription: payload.shortDescription,
      fullDescription: payload.fullDescription,
      brand: new mongoose.Types.ObjectId(payload.brandId),
      category: new mongoose.Types.ObjectId(payload.categoryId),
      subcategory: payload.subcategoryId
        ? new mongoose.Types.ObjectId(payload.subcategoryId)
        : null,
      productType: payload.productType,
      modelNumber: payload.modelNumber,
      barcode: payload.barcode,
      status: payload.status,
      publicationStatus: payload.publicationStatus,
      availability: derivedAvailability,
      stockCount: derivedStock,
      tags: [...payload.tags],
      searchKeywords: [...payload.searchKeywords],
      pricing: {
        sellingPrice: payload.pricing.sellingPrice,
        originalPrice: payload.pricing.originalPrice,
        discountType: payload.pricing.discountType,
        discountValue: payload.pricing.discountValue,
        taxPercentage: payload.pricing.taxPercentage,
        taxInclusive: payload.pricing.taxInclusive,
        currency: payload.pricing.currency,
        costPrice: payload.pricing.costPrice ?? 0,
        minimumSellingPrice: payload.pricing.minimumSellingPrice ?? 0,
      },
      mainImage,
      galleryImages: [],
      specifications: [...payload.specifications],
      variants: [...payload.variants],
      warrantyDetails: payload.warrantyDetails,
      warrantyDuration: payload.warrantyDuration,
      returnPolicy: payload.returnPolicy,
      returnPolicyDescription: payload.returnPolicyDescription,
      countryOfOrigin: payload.countryOfOrigin,
      manufacturer: payload.manufacturer,
      packageContents: [...payload.packageContents],
      dimensions: payload.dimensions,
      shippingInfo: payload.shippingInfo,
      safetyInfo: payload.safetyInfo,
      condition: payload.condition,
      seo: payload.seo,
      isFeatured: payload.isFeatured,
      isNewArrival: payload.isNewArrival,
      isBestSeller: false,
      isTrending: payload.isTrending,
      isRecommended: payload.isRecommended,
      showOnHomepage: payload.showOnHomepage,
      displayPriority: payload.displayPriority,
      badge: payload.badge,
      publishedAt: new Date(),
      isArchived: payload.status === 'archived',
      archivedAt: payload.status === 'archived' ? new Date() : null,
      createdBy: new mongoose.Types.ObjectId(actor.id),
      lastModifiedBy: new mongoose.Types.ObjectId(actor.id),
    });

    this.invalidateCatalogAnalyticsCache();
    await recordSecurityAuditEvent(req, {
      eventType: 'product_created',
      actorUserId: actor.id,
      action: `create_product:${created.sku}`,
      targetResource: `/api/v1/admin/products/${created._id.toString()}`,
      outcome: 'success',
      reason: `Created product ${created.name} (${created.status}/${created.publicationStatus})`,
    });

    return this.getProductById(created._id.toString(), actor);
  }

  public async updateProduct(
    rawProductId: string,
    payload: AdminProductWritePayload,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const existing = await ProductModel.findById(id)
      .select('+pricing.costPrice +pricing.minimumSellingPrice')
      .exec();
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    if (
      payload.publicationStatus === 'published' &&
      existing.publicationStatus !== 'published' &&
      !hasPublishPermission(actor)
    ) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Publishing a product requires products:publish permission.',
      );
    }

    await Promise.all([
      this.verifyReferencesExist({
        categoryId: payload.categoryId,
        subcategoryId: payload.subcategoryId,
        brandId: payload.brandId,
      }),
      this.verifyUniqueness({
        excludeId: id,
        sku: payload.sku,
        slug: payload.slug,
        variants: payload.variants,
      }),
    ]);

    const nextMainImage = payload.mainImage ?? existing.mainImage;
    if (
      payload.publicationStatus === 'published' &&
      nextMainImage.url === DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL &&
      existing.galleryImages.length === 0
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'At least one uploaded product image is required before publishing.',
      );
    }

    existing.name = payload.name;
    existing.slug = payload.slug;
    existing.sku = payload.sku;
    existing.shortDescription = payload.shortDescription;
    existing.fullDescription = payload.fullDescription;
    existing.productType = payload.productType;
    existing.category = new mongoose.Types.ObjectId(payload.categoryId);
    existing.subcategory = payload.subcategoryId
      ? new mongoose.Types.ObjectId(payload.subcategoryId)
      : null;
    existing.brand = new mongoose.Types.ObjectId(payload.brandId);
    existing.modelNumber = payload.modelNumber;
    existing.barcode = payload.barcode;
    existing.tags = [...payload.tags];
    existing.searchKeywords = [...payload.searchKeywords];

    existing.pricing = {
      sellingPrice: payload.pricing.sellingPrice,
      originalPrice: payload.pricing.originalPrice,
      discountPercentage: existing.pricing.discountPercentage,
      discountType: payload.pricing.discountType,
      discountValue: payload.pricing.discountValue,
      taxPercentage: payload.pricing.taxPercentage,
      taxInclusive: payload.pricing.taxInclusive,
      currency: payload.pricing.currency,
      costPrice:
        payload.pricing.costPrice !== undefined
          ? payload.pricing.costPrice
          : existing.pricing.costPrice,
      minimumSellingPrice:
        payload.pricing.minimumSellingPrice !== undefined
          ? payload.pricing.minimumSellingPrice
          : existing.pricing.minimumSellingPrice,
    };

    if (payload.stockCount !== undefined) {
      existing.stockCount = payload.stockCount;
    }
    if (payload.availability !== undefined) {
      existing.availability = payload.availability;
    }
    existing.mainImage = nextMainImage;
    existing.specifications = [...payload.specifications];
    existing.variants = payload.variants.map((v) => {
      const prior = existing.variants.find((ov) => ov.variantSku === v.variantSku);
      return {
        ...v,
        images: v.images.length > 0 ? [...v.images] : (prior?.images ?? []),
      };
    });

    existing.warrantyDetails = payload.warrantyDetails;
    existing.warrantyDuration = payload.warrantyDuration;
    existing.returnPolicy = payload.returnPolicy;
    existing.returnPolicyDescription = payload.returnPolicyDescription;
    existing.countryOfOrigin = payload.countryOfOrigin;
    existing.manufacturer = payload.manufacturer;
    existing.packageContents = [...payload.packageContents];
    existing.dimensions = payload.dimensions;
    existing.shippingInfo = payload.shippingInfo;
    existing.safetyInfo = payload.safetyInfo;
    existing.condition = payload.condition;
    existing.seo = payload.seo;
    existing.status = payload.status;
    existing.publicationStatus = payload.publicationStatus;
    existing.isFeatured = payload.isFeatured;
    existing.isNewArrival = payload.isNewArrival;
    existing.isTrending = payload.isTrending;
    existing.isRecommended = payload.isRecommended;
    existing.showOnHomepage = payload.showOnHomepage;
    existing.displayPriority = payload.displayPriority;
    existing.badge = payload.badge;
    if (payload.status === 'archived') {
      existing.isArchived = true;
      existing.archivedAt = existing.archivedAt ?? new Date();
      existing.publicationStatus = 'unpublished';
    } else {
      existing.isArchived = false;
      existing.archivedAt = null;
    }
    existing.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);

    await existing.save();

    this.invalidateCatalogAnalyticsCache();
    await recordSecurityAuditEvent(req, {
      eventType: 'product_updated',
      actorUserId: actor.id,
      action: `update_product:${existing.sku}`,
      targetResource: `/api/v1/admin/products/${existing._id.toString()}`,
      outcome: 'success',
      reason: `Updated product details for ${existing.name}`,
    });

    return this.getProductById(existing._id.toString(), actor);
  }

  public async updateStatus(
    rawProductId: string,
    action: AdminProductStatusAction,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    let eventType:
      'product_published' | 'product_unpublished' | 'product_archived' | 'product_updated' =
      'product_updated';

    if (action === 'publish' || action === 'activate') {
      if (
        doc.mainImage.url === DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL &&
        doc.galleryImages.length === 0
      ) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Cannot publish a product without at least one product image.',
        );
      }
      doc.status = doc.stockCount === 0 ? 'out_of_stock' : 'active';
      doc.publicationStatus = 'published';
      doc.isArchived = false;
      doc.archivedAt = null;
      doc.publishedAt = new Date();
      eventType = 'product_published';
    } else if (action === 'unpublish' || action === 'draft') {
      doc.publicationStatus = 'unpublished';
      if (action === 'draft') {
        doc.status = 'draft';
      }
      doc.isArchived = false;
      doc.archivedAt = null;
      eventType = 'product_unpublished';
    } else if (action === 'archive') {
      doc.status = 'archived';
      doc.publicationStatus = 'unpublished';
      doc.isArchived = true;
      doc.archivedAt = new Date();
      eventType = 'product_archived';
    }

    doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();

    this.invalidateCatalogAnalyticsCache();
    await recordSecurityAuditEvent(req, {
      eventType,
      actorUserId: actor.id,
      action: `${action}_product:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/status`,
      outcome: 'success',
      reason: `Product status set to ${doc.status} / ${doc.publicationStatus}`,
    });

    return this.getProductById(doc._id.toString(), actor);
  }

  private async generateUniqueCopySku(baseSku: string): Promise<string> {
    let idx = 1;
    while (idx < 100) {
      const candidate = idx === 1 ? `${baseSku}-COPY` : `${baseSku}-COPY-${idx}`;
      const exists = await ProductModel.exists({ sku: candidate });
      if (!exists) {
        return candidate;
      }
      idx += 1;
    }
    return `${baseSku}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  }

  private async generateUniqueCopySlug(baseSlug: string): Promise<string> {
    let idx = 1;
    while (idx < 100) {
      const candidate = idx === 1 ? `${baseSlug}-copy` : `${baseSlug}-copy-${idx}`;
      const exists = await ProductModel.exists({ slug: candidate });
      if (!exists) {
        return candidate;
      }
      idx += 1;
    }
    return `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;
  }

  public async duplicateProduct(
    rawProductId: string,
    input: DuplicateProductInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');

    const rawIdemKey = req.headers['x-idempotency-key'];
    const idempotencyKey =
      typeof rawIdemKey === 'string' && rawIdemKey.trim().length > 0
        ? `${actor.id}:${id.toString()}:${rawIdemKey.trim()}`
        : null;

    if (idempotencyKey) {
      const cached = this.duplicateIdempotencyStore.get(idempotencyKey);
      if (cached && cached.expiresAt > Date.now()) {
        return this.getProductById(cached.productId, actor);
      }
    }

    const source = await ProductModel.findById(id)
      .select('+pricing.costPrice +pricing.minimumSellingPrice')
      .lean()
      .exec();
    if (!source) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Source product not found.');
    }

    const targetName = input.name ?? `${source.name} (Copy)`;
    const targetSku = input.sku ?? (await this.generateUniqueCopySku(source.sku));
    const targetSlug =
      input.slug ??
      (await this.generateUniqueCopySlug(slugifyProductName(source.slug) || 'product'));

    const existingClash = await ProductModel.exists({
      $or: [{ sku: targetSku }, { slug: targetSlug }],
    });
    if (existingClash) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Duplicate SKU or slug already exists for target copy.',
      );
    }

    const copiedVariants = await Promise.all(
      (source.variants ?? []).map(async (v, index) => ({
        variantName: v.variantName ?? '',
        variantSku: await this.generateUniqueCopySku(v.variantSku),
        attributes: v.attributes,
        priceOverride: v.priceOverride,
        mrpOverride: v.mrpOverride ?? null,
        images: input.copyImages ? v.images : [],
        inventoryId: `INV-COPY-${index + 1}-${crypto.randomUUID().slice(0, 6)}`,
        stockQuantity: 0,
        availability: 'out_of_stock' as const,
        isActive: false,
      })),
    );

    const copiedMainImage = input.copyImages
      ? source.mainImage
      : {
          id: 'placeholder-draft',
          url: DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL,
          publicId: 'placeholder-draft',
          alt: targetName,
          caption: '',
          width: 400,
          height: 400,
          order: 0,
        };

    const created = await ProductModel.create({
      name: targetName,
      slug: targetSlug,
      sku: targetSku,
      shortDescription: source.shortDescription,
      fullDescription: source.fullDescription,
      brand: source.brand,
      category: source.category,
      subcategory: source.subcategory,
      productType: source.productType,
      modelNumber: source.modelNumber ?? '',
      barcode: '',
      status: 'draft',
      publicationStatus: 'unpublished',
      availability: 'out_of_stock',
      stockCount: 0,
      tags: source.tags ?? [],
      searchKeywords: source.searchKeywords ?? [],
      pricing: {
        sellingPrice: source.pricing.sellingPrice,
        originalPrice: source.pricing.originalPrice,
        discountPercentage: source.pricing.discountPercentage,
        discountType: source.pricing.discountType ?? 'none',
        discountValue: source.pricing.discountValue ?? 0,
        taxPercentage: source.pricing.taxPercentage,
        taxInclusive: source.pricing.taxInclusive,
        currency: source.pricing.currency,
        costPrice: source.pricing.costPrice ?? 0,
        minimumSellingPrice: source.pricing.minimumSellingPrice ?? 0,
      },
      mainImage: copiedMainImage,
      galleryImages: input.copyImages ? (source.galleryImages ?? []) : [],
      specifications: source.specifications ?? [],
      attributes: source.attributes ?? {},
      variants: copiedVariants,
      warrantyDetails: source.warrantyDetails,
      warrantyDuration: source.warrantyDuration ?? '1 Year',
      returnPolicy: source.returnPolicy,
      returnPolicyDescription: source.returnPolicyDescription ?? '',
      countryOfOrigin: source.countryOfOrigin,
      manufacturer: source.manufacturer,
      packageContents: source.packageContents ?? [],
      dimensions: source.dimensions ?? {},
      shippingInfo: source.shippingInfo,
      safetyInfo: source.safetyInfo ?? '',
      condition: source.condition,
      seo: {
        title: `${targetName} | Buy Online`,
        description: source.shortDescription,
        canonicalUrl: `/products/${targetSlug}`,
        ogImage: copiedMainImage.url,
      },
      isFeatured: false,
      isBestSeller: false,
      isNewArrival: false,
      isTrending: false,
      isRecommended: false,
      showOnHomepage: false,
      displayPriority: 0,
      rating: { average: 0, count: 0 },
      popularityScore: 0,
      badge: null,
      isArchived: false,
      archivedAt: null,
      createdBy: new mongoose.Types.ObjectId(actor.id),
      lastModifiedBy: new mongoose.Types.ObjectId(actor.id),
    });

    if (idempotencyKey) {
      this.duplicateIdempotencyStore.set(idempotencyKey, {
        productId: created._id.toString(),
        expiresAt: Date.now() + 30_000,
      });
    }

    this.invalidateCatalogAnalyticsCache();
    await recordSecurityAuditEvent(req, {
      eventType: 'product_duplicated',
      actorUserId: actor.id,
      action: `duplicate_product:${source.sku}->${created.sku}`,
      targetResource: `/api/v1/admin/products/${created._id.toString()}`,
      outcome: 'success',
      reason: `Duplicated product ${source._id.toString()} into draft ${created.sku}`,
    });

    return this.getProductById(created._id.toString(), actor);
  }

  private async cleanupUnreferencedProductImages(
    images: readonly ProductImageAsset[],
  ): Promise<number> {
    let cleaned = 0;
    for (const img of images) {
      if (!img.storageKey) {
        continue;
      }
      const stillReferenced = await ProductModel.exists({
        $or: [
          { 'mainImage.storageKey': img.storageKey },
          { 'galleryImages.storageKey': img.storageKey },
          { 'variants.images.storageKey': img.storageKey },
        ],
      });
      if (!stillReferenced) {
        await localStorageProvider.deleteObject(img.storageKey);
        cleaned += 1;
      }
    }
    return cleaned;
  }

  public async deleteProduct(
    rawProductId: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<DeleteProductOutcomeDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const hasOrders = await OrderModel.exists({ 'items.product': id });
    if (hasOrders) {
      doc.status = 'archived';
      doc.publicationStatus = 'unpublished';
      doc.isArchived = true;
      doc.archivedAt = doc.archivedAt ?? new Date();
      doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
      await doc.save();

      this.invalidateCatalogAnalyticsCache();
      await recordSecurityAuditEvent(req, {
        eventType: 'product_archived',
        actorUserId: actor.id,
        action: `soft_archive_product:${doc.sku}`,
        targetResource: `/api/v1/admin/products/${id.toString()}`,
        outcome: 'success',
        reason: 'Product preserved via archive because historical orders reference it',
      });

      return {
        productId: id.toString(),
        outcome: 'archived_for_order_integrity',
        message:
          'Product is referenced by historical orders and was safely archived instead of permanently deleted.',
        cleanedImagesCount: 0,
      };
    }

    const imagesToCheck: ProductImageAsset[] = [
      doc.mainImage,
      ...(doc.galleryImages ?? []),
      ...(doc.variants ?? []).flatMap((v) => v.images ?? []),
    ];

    await ProductModel.deleteOne({ _id: id }).exec();
    const cleanedImagesCount = await this.cleanupUnreferencedProductImages(imagesToCheck);

    this.invalidateCatalogAnalyticsCache();
    await recordSecurityAuditEvent(req, {
      eventType: 'product_deleted',
      actorUserId: actor.id,
      action: `delete_product:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${id.toString()}`,
      outcome: 'success',
      reason: `Permanently deleted product ${doc.sku}; cleaned ${cleanedImagesCount} image objects`,
    });

    return {
      productId: id.toString(),
      outcome: 'deleted',
      message: 'Product permanently deleted.',
      cleanedImagesCount,
    };
  }

  public async bulkAction(
    input: BulkProductActionInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{
    readonly action: BulkProductActionInput['action'];
    readonly processedCount: number;
    readonly archivedInsteadOfDeleted: number;
  }> {
    let processedCount = 0;
    let archivedInsteadOfDeleted = 0;

    for (const productId of input.productIds) {
      if (input.action === 'delete') {
        const res = await this.deleteProduct(productId, actor, req);
        processedCount += 1;
        if (res.outcome === 'archived_for_order_integrity') {
          archivedInsteadOfDeleted += 1;
        }
      } else {
        await this.updateStatus(productId, input.action, actor, req);
        processedCount += 1;
      }
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'product_bulk_updated',
      actorUserId: actor.id,
      action: `bulk_${input.action}`,
      targetResource: '/api/v1/admin/products/bulk',
      outcome: 'success',
      reason: `Bulk action ${input.action} processed ${processedCount} products`,
    });

    return {
      action: input.action,
      processedCount,
      archivedInsteadOfDeleted,
    };
  }
}

export const adminProductService = new AdminProductService();
