import type { Request } from 'express';
import type { Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { BrandModel, type IBrandDocument } from '../../../modules/brands/models/brand.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { validateCatalogImageBuffer } from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import type {
  AdminBrandDto,
  AdminBrandListQuery,
  AdminBrandListResponseDto,
  BrandWriteInput,
} from '../types/admin-catalog.types';

function toIso(date: Date | null | undefined): string {
  return (date ?? new Date()).toISOString();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class AdminBrandService {
  public async listBrands(query: AdminBrandListQuery): Promise<AdminBrandListResponseDto> {
    const filter: Record<string, unknown> = {};
    if (!query.includeArchived) {
      filter['isArchived'] = { $ne: true };
    }
    if (query.status !== 'all') {
      filter['status'] = query.status;
    }
    if (query.country) {
      filter['countryOfOrigin'] = new RegExp(escapeRegex(query.country), 'i');
    }
    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search), 'i');
      filter['$or'] = [{ name: rx }, { slug: rx }, { countryOfOrigin: rx }];
    }

    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems, productCounts, total, active, inactive, archived] = await Promise.all([
      BrandModel.find(filter)
        .sort({ displayOrder: 1, name: 1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      BrandModel.countDocuments(filter).exec(),
      ProductModel.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $group: { _id: '$brand', count: { $sum: 1 } } },
      ]),
      BrandModel.countDocuments({ isArchived: { $ne: true } }).exec(),
      BrandModel.countDocuments({ isArchived: { $ne: true }, status: 'active' }).exec(),
      BrandModel.countDocuments({ isArchived: { $ne: true }, status: 'inactive' }).exec(),
      BrandModel.countDocuments({ isArchived: true }).exec(),
    ]);

    const productCountMap = new Map<string, number>();
    for (const row of productCounts) {
      if (row._id) {
        productCountMap.set(String(row._id), row.count);
      }
    }

    return {
      brands: docs.map((d) => ({
        id: String(d._id),
        name: d.name,
        slug: d.slug,
        description: d.description ?? '',
        logoUrl: d.logoUrl ?? '',
        logoPublicId: d.logoPublicId ?? '',
        bannerImage: d.bannerImage
          ? {
              url: d.bannerImage.url,
              publicId: d.bannerImage.publicId ?? '',
              alt: d.bannerImage.alt ?? d.name,
            }
          : null,
        website: d.website ?? '',
        countryOfOrigin: d.countryOfOrigin ?? 'India',
        status: d.status,
        isArchived: Boolean(d.isArchived),
        archivedAt: d.archivedAt ? d.archivedAt.toISOString() : null,
        displayOrder: d.displayOrder ?? 0,
        seo: {
          title: d.seo?.title || d.name,
          description: d.seo?.description || d.description || '',
        },
        productCount: productCountMap.get(String(d._id)) ?? 0,
        createdAt: toIso(d.createdAt),
        updatedAt: toIso(d.updatedAt),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
      },
      summary: { total, active, inactive, archived },
    };
  }

  public async getBrandById(rawId: string): Promise<AdminBrandDto> {
    const id = assertValidObjectId(rawId, 'brandId');
    const doc = await BrandModel.findById(id).lean();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Brand not found.');
    }
    return this.buildSingleDto(doc);
  }

  public async createBrand(
    input: BrandWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminBrandDto> {
    const slug = input.slug!;
    const conflict = await BrandModel.findOne({ slug }).select('_id').lean();
    if (conflict) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Brand slug "${slug}" already exists.`);
    }

    const created = await BrandModel.create({
      name: input.name!,
      slug,
      description: input.description ?? '',
      logoUrl: input.logoUrl ?? '',
      logoPublicId: '',
      bannerImage: input.bannerImage ?? null,
      website: input.website ?? '',
      countryOfOrigin: input.countryOfOrigin ?? 'India',
      status: input.status ?? 'active',
      isArchived: Boolean(input.isArchived),
      archivedAt: input.isArchived ? new Date() : null,
      displayOrder: input.displayOrder ?? 0,
      seo: {
        title: input.seo?.title ?? input.name!,
        description: input.seo?.description ?? input.description ?? '',
      },
    });

    analyticsCache.clear();
    publicCatalogCache.invalidateBrands();
    await recordSecurityAuditEvent(req, {
      eventType: 'brand_created',
      actorUserId: actor.id,
      action: 'admin_create_brand',
      targetResource: `brand:${created._id.toString()}`,
      outcome: 'success',
      reason: `Created brand "${created.name}"`,
    });

    return this.buildSingleDto(created.toObject());
  }

  public async updateBrand(
    rawBrandId: string,
    input: BrandWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminBrandDto> {
    const id = assertValidObjectId(rawBrandId, 'brandId');
    const doc = await BrandModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Brand not found.');
    }

    if (input.slug && input.slug !== doc.slug) {
      const conflict = await BrandModel.findOne({ slug: input.slug, _id: { $ne: id } })
        .select('_id')
        .lean();
      if (conflict) {
        throw new ApiError(HTTP_STATUS.CONFLICT, `Brand slug "${input.slug}" is already in use.`);
      }
      doc.slug = input.slug;
    }

    if (input.name !== undefined) {
      doc.name = input.name;
    }
    if (input.description !== undefined) {
      doc.description = input.description;
    }
    if (input.logoUrl !== undefined) {
      doc.logoUrl = input.logoUrl;
    }
    if (input.bannerImage !== undefined) {
      doc.bannerImage = input.bannerImage;
    }
    if (input.website !== undefined) {
      doc.website = input.website;
    }
    if (input.countryOfOrigin !== undefined) {
      doc.countryOfOrigin = input.countryOfOrigin;
    }
    if (input.status !== undefined) {
      doc.status = input.status;
    }
    if (input.isArchived !== undefined) {
      doc.isArchived = input.isArchived;
      doc.archivedAt = input.isArchived ? (doc.archivedAt ?? new Date()) : null;
      if (input.isArchived) {
        doc.status = 'inactive';
      }
    }
    if (input.displayOrder !== undefined) {
      doc.displayOrder = input.displayOrder;
    }
    if (input.seo !== undefined) {
      doc.seo = {
        title: input.seo.title ?? doc.seo?.title ?? doc.name,
        description: input.seo.description ?? doc.seo?.description ?? doc.description,
      };
    }

    await doc.save();
    analyticsCache.clear();
    publicCatalogCache.invalidateBrands();

    await recordSecurityAuditEvent(req, {
      eventType: 'brand_updated',
      actorUserId: actor.id,
      action: 'admin_update_brand',
      targetResource: `brand:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Updated brand "${doc.name}"`,
    });

    return this.buildSingleDto(doc.toObject());
  }

  public async uploadBrandMedia(
    rawBrandId: string,
    target: 'logo' | 'banner',
    file: { readonly originalName: string; readonly mimeType: string; readonly buffer: Buffer },
    alt: string | undefined,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminBrandDto> {
    const id = assertValidObjectId(rawBrandId, 'brandId');
    const doc = await BrandModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Brand not found.');
    }

    const validated = validateCatalogImageBuffer({
      originalName: file.originalName,
      declaredMimeType: file.mimeType,
      buffer: file.buffer,
    });

    const stored = await localStorageProvider.saveBrandMedia(validated);
    const oldPublicId = target === 'banner' ? doc.bannerImage?.publicId : doc.logoPublicId;

    if (target === 'banner') {
      doc.bannerImage = {
        url: stored.publicUrl,
        publicId: stored.storageKey,
        alt: alt?.trim() || `${doc.name} banner`,
      };
    } else {
      doc.logoUrl = stored.publicUrl;
      doc.logoPublicId = stored.storageKey;
    }

    await doc.save();
    publicCatalogCache.invalidateBrands();

    if (oldPublicId && oldPublicId.startsWith('brands/')) {
      await localStorageProvider.deleteObject(oldPublicId).catch(() => undefined);
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'brand_media_updated',
      actorUserId: actor.id,
      action: 'admin_upload_brand_media',
      targetResource: `brand:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Updated brand ${target}`,
    });

    return this.buildSingleDto(doc.toObject());
  }

  public async deleteBrand(
    rawBrandId: string,
    mode: 'archive' | 'delete',
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }> {
    const id = assertValidObjectId(rawBrandId, 'brandId');
    const doc = await BrandModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Brand not found.');
    }

    if (mode === 'archive') {
      doc.status = 'inactive';
      doc.isArchived = true;
      doc.archivedAt = new Date();
      await doc.save();
      analyticsCache.clear();
      publicCatalogCache.invalidateBrands();

      await recordSecurityAuditEvent(req, {
        eventType: 'brand_deleted',
        actorUserId: actor.id,
        action: 'admin_archive_brand',
        targetResource: `brand:${id.toString()}`,
        outcome: 'success',
        reason: `Archived brand "${doc.name}"`,
      });
      return { deletedId: id.toString(), mode: 'archive' };
    }

    const productCount = await ProductModel.countDocuments({ brand: id }).exec();
    if (productCount > 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cannot permanently delete brand "${doc.name}" because ${productCount} product(s) are assigned to it. Archive the brand instead to preserve product & order integrity.`,
        [{ field: 'brand', message: 'BRAND_IN_USE' }],
      );
    }

    if (doc.logoPublicId?.startsWith('brands/')) {
      await localStorageProvider.deleteObject(doc.logoPublicId).catch(() => undefined);
    }
    if (doc.bannerImage?.publicId?.startsWith('brands/')) {
      await localStorageProvider.deleteObject(doc.bannerImage.publicId).catch(() => undefined);
    }

    await BrandModel.deleteOne({ _id: id }).exec();
    analyticsCache.clear();
    publicCatalogCache.invalidateBrands();

    await recordSecurityAuditEvent(req, {
      eventType: 'brand_deleted',
      actorUserId: actor.id,
      action: 'admin_delete_brand',
      targetResource: `brand:${id.toString()}`,
      outcome: 'success',
      reason: `Deleted brand "${doc.name}"`,
    });

    return { deletedId: id.toString(), mode: 'delete' };
  }

  private async buildSingleDto(
    doc: Pick<
      IBrandDocument,
      | '_id'
      | 'name'
      | 'slug'
      | 'description'
      | 'logoUrl'
      | 'logoPublicId'
      | 'bannerImage'
      | 'website'
      | 'countryOfOrigin'
      | 'status'
      | 'isArchived'
      | 'archivedAt'
      | 'displayOrder'
      | 'seo'
      | 'createdAt'
      | 'updatedAt'
    >,
  ): Promise<AdminBrandDto> {
    const productCount = await ProductModel.countDocuments({ brand: doc._id }).exec();
    return {
      id: String(doc._id),
      name: doc.name,
      slug: doc.slug,
      description: doc.description ?? '',
      logoUrl: doc.logoUrl ?? '',
      logoPublicId: doc.logoPublicId ?? '',
      bannerImage: doc.bannerImage
        ? {
            url: doc.bannerImage.url,
            publicId: doc.bannerImage.publicId ?? '',
            alt: doc.bannerImage.alt ?? doc.name,
          }
        : null,
      website: doc.website ?? '',
      countryOfOrigin: doc.countryOfOrigin ?? 'India',
      status: doc.status,
      isArchived: Boolean(doc.isArchived),
      archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
      displayOrder: doc.displayOrder ?? 0,
      seo: {
        title: doc.seo?.title || doc.name,
        description: doc.seo?.description || doc.description || '',
      },
      productCount,
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }
}

export const adminBrandService = new AdminBrandService();
