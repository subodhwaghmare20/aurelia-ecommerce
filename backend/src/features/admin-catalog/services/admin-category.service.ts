import type { Request } from 'express';
import mongoose, { type Types } from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import {
  CategoryModel,
  type ICategoryDocument,
} from '../../../modules/categories/models/category.model';
import type { CategoryImage, CategorySeo } from '../../../modules/categories/types/category.types';
import { ProductModel } from '../../../modules/products/models/product.model';
import { validateCatalogImageBuffer } from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import type {
  AdminCategoryDto,
  AdminCategoryListQuery,
  AdminCategoryListResponseDto,
  CategoryReorderItemInput,
  CategoryWriteInput,
} from '../types/admin-catalog.types';

function toIso(date: Date | null | undefined): string {
  return (date ?? new Date()).toISOString();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class AdminCategoryService {
  public async listCategories(
    query: AdminCategoryListQuery,
  ): Promise<AdminCategoryListResponseDto> {
    const [allDocs, productCounts] = await Promise.all([
      CategoryModel.find({}).sort({ displayOrder: 1, name: 1 }).lean(),
      ProductModel.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),
    ]);

    const productCountMap = new Map<string, number>();
    for (const row of productCounts) {
      if (row._id) {
        productCountMap.set(String(row._id), row.count);
      }
    }

    const nameMap = new Map<string, string>();
    const childCountMap = new Map<string, number>();
    for (const doc of allDocs) {
      nameMap.set(String(doc._id), doc.name);
      if (doc.parentCategory) {
        const pid = String(doc.parentCategory);
        childCountMap.set(pid, (childCountMap.get(pid) ?? 0) + 1);
      }
    }

    const summary = {
      total: allDocs.filter((d) => !d.isArchived).length,
      active: allDocs.filter((d) => !d.isArchived && d.status === 'active').length,
      inactive: allDocs.filter((d) => !d.isArchived && d.status === 'inactive').length,
      archived: allDocs.filter((d) => Boolean(d.isArchived)).length,
      rootCount: allDocs.filter((d) => !d.isArchived && !d.parentCategory).length,
    };

    const searchRegex = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;

    const filteredDocs = allDocs.filter((doc) => {
      const archived = Boolean(doc.isArchived);
      if (!query.includeArchived && archived) {
        return false;
      }
      if (query.status !== 'all' && doc.status !== query.status) {
        return false;
      }
      if (query.parentId === 'root' && doc.parentCategory !== null) {
        return false;
      }
      if (
        query.parentId &&
        query.parentId !== 'root' &&
        String(doc.parentCategory ?? '') !== query.parentId
      ) {
        return false;
      }
      if (searchRegex && !searchRegex.test(doc.name) && !searchRegex.test(doc.slug)) {
        return false;
      }
      return true;
    });

    const mapNode = (
      doc: (typeof allDocs)[number],
      subcategories: AdminCategoryDto[] = [],
    ): AdminCategoryDto => {
      const id = String(doc._id);
      const pid = doc.parentCategory ? String(doc.parentCategory) : null;
      return {
        id,
        name: doc.name,
        slug: doc.slug,
        description: doc.description ?? '',
        image: {
          url: doc.image?.url ?? '/images/categories/electronics.svg',
          publicId: doc.image?.publicId ?? '',
          alt: doc.image?.alt ?? doc.name,
        },
        bannerImage: doc.bannerImage
          ? {
              url: doc.bannerImage.url,
              publicId: doc.bannerImage.publicId ?? '',
              alt: doc.bannerImage.alt ?? doc.name,
            }
          : null,
        parentCategoryId: pid,
        parentCategoryName: pid ? (nameMap.get(pid) ?? null) : null,
        status: doc.status,
        isArchived: Boolean(doc.isArchived),
        archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null,
        displayOrder: doc.displayOrder ?? 0,
        seo: {
          title: doc.seo?.title ?? doc.name,
          description: doc.seo?.description ?? doc.description ?? '',
        },
        productCount: productCountMap.get(id) ?? 0,
        directChildCount: childCountMap.get(id) ?? 0,
        subcategories,
        createdAt: toIso(doc.createdAt),
        updatedAt: toIso(doc.updatedAt),
      };
    };

    const flat = filteredDocs.map((d) => mapNode(d, []));

    // Build tree from filtered documents (promoting orphaned nodes whose parent wasn't included)
    const nodeMap = new Map<string, AdminCategoryDto & { subcategories: AdminCategoryDto[] }>();
    for (const d of filteredDocs) {
      nodeMap.set(
        String(d._id),
        mapNode(d, []) as AdminCategoryDto & { subcategories: AdminCategoryDto[] },
      );
    }
    const tree: AdminCategoryDto[] = [];
    for (const d of filteredDocs) {
      const id = String(d._id);
      const node = nodeMap.get(id);
      if (!node) {
        continue;
      }
      const pid = d.parentCategory ? String(d.parentCategory) : null;
      if (pid && nodeMap.has(pid)) {
        nodeMap.get(pid)!.subcategories.push(node);
      } else {
        tree.push(node);
      }
    }

    return { tree, flat, summary };
  }

  public async getCategoryById(rawId: string): Promise<AdminCategoryDto> {
    const id = assertValidObjectId(rawId, 'categoryId');
    const doc = await CategoryModel.findById(id).lean();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Category not found.');
    }
    return this.buildSingleDto(doc);
  }

  public async createCategory(
    input: CategoryWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminCategoryDto> {
    const slug = input.slug!;
    const existingSlug = await CategoryModel.findOne({ slug }).select('_id').lean();
    if (existingSlug) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Category slug "${slug}" already exists.`);
    }

    let parentObjectId: Types.ObjectId | null = null;
    if (input.parentCategoryId) {
      parentObjectId = assertValidObjectId(input.parentCategoryId, 'parentCategoryId');
      const parentDoc = await CategoryModel.findById(parentObjectId)
        .select('_id isArchived')
        .lean();
      if (!parentDoc || parentDoc.isArchived) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Selected parent category does not exist or is archived.',
        );
      }
    }

    const created = await CategoryModel.create({
      name: input.name!,
      slug,
      description: input.description ?? '',
      image: input.image ?? {
        url: '/images/categories/electronics.svg',
        publicId: '',
        alt: input.name!,
      },
      bannerImage: input.bannerImage ?? null,
      parentCategory: parentObjectId,
      subcategories: [],
      status: input.status ?? 'active',
      isArchived: Boolean(input.isArchived),
      archivedAt: input.isArchived ? new Date() : null,
      displayOrder: input.displayOrder ?? 0,
      seo: {
        title: input.seo?.title ?? input.name!,
        description: input.seo?.description ?? input.description ?? '',
      },
    });

    if (parentObjectId) {
      await CategoryModel.updateOne(
        { _id: parentObjectId },
        { $addToSet: { subcategories: created._id } },
      ).exec();
    }

    analyticsCache.clear();
    publicCatalogCache.invalidateCategories();
    await recordSecurityAuditEvent(req, {
      eventType: 'category_created',
      actorUserId: actor.id,
      action: 'admin_create_category',
      targetResource: `category:${created._id.toString()}`,
      outcome: 'success',
      reason: `Created category "${created.name}"`,
    });

    return this.buildSingleDto(created.toObject());
  }

  public async updateCategory(
    rawCategoryId: string,
    input: CategoryWriteInput,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminCategoryDto> {
    const id = assertValidObjectId(rawCategoryId, 'categoryId');
    const existing = await CategoryModel.findById(id).exec();
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Category not found.');
    }

    if (input.slug && input.slug !== existing.slug) {
      const conflict = await CategoryModel.findOne({ slug: input.slug, _id: { $ne: id } })
        .select('_id')
        .lean();
      if (conflict) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Category slug "${input.slug}" is already in use.`,
        );
      }
      existing.slug = input.slug;
    }

    const previousParentId = existing.parentCategory ? existing.parentCategory.toString() : null;
    if (input.parentCategoryId !== undefined) {
      if (input.parentCategoryId === null) {
        existing.parentCategory = null;
      } else {
        const nextParentId = assertValidObjectId(input.parentCategoryId, 'parentCategoryId');
        if (nextParentId.equals(id)) {
          throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Category cannot be its own parent.');
        }
        await this.assertNoCircularHierarchy(id, nextParentId);
        existing.parentCategory = nextParentId;
      }
    }

    if (input.name !== undefined) {
      existing.name = input.name;
    }
    if (input.description !== undefined) {
      existing.description = input.description;
    }
    if (input.status !== undefined) {
      existing.status = input.status;
    }
    if (input.isArchived !== undefined) {
      existing.isArchived = input.isArchived;
      existing.archivedAt = input.isArchived ? (existing.archivedAt ?? new Date()) : null;
      if (input.isArchived) {
        existing.status = 'inactive';
      }
    }
    if (input.displayOrder !== undefined) {
      existing.displayOrder = input.displayOrder;
    }
    if (input.image !== undefined) {
      existing.image = input.image;
    }
    if (input.bannerImage !== undefined) {
      existing.bannerImage = input.bannerImage;
    }
    if (input.seo !== undefined) {
      existing.seo = {
        title: input.seo.title ?? existing.seo?.title ?? existing.name,
        description: input.seo.description ?? existing.seo?.description ?? existing.description,
      };
    }

    await existing.save();

    const nextParentStr = existing.parentCategory ? existing.parentCategory.toString() : null;
    if (previousParentId !== nextParentStr) {
      if (previousParentId) {
        await CategoryModel.updateOne(
          { _id: new mongoose.Types.ObjectId(previousParentId) },
          { $pull: { subcategories: existing._id } },
        ).exec();
      }
      if (nextParentStr) {
        await CategoryModel.updateOne(
          { _id: existing.parentCategory },
          { $addToSet: { subcategories: existing._id } },
        ).exec();
      }
    }

    analyticsCache.clear();
    publicCatalogCache.invalidateCategories();
    await recordSecurityAuditEvent(req, {
      eventType: 'category_updated',
      actorUserId: actor.id,
      action: 'admin_update_category',
      targetResource: `category:${existing._id.toString()}`,
      outcome: 'success',
      reason: `Updated category "${existing.name}"`,
    });

    return this.buildSingleDto(existing.toObject());
  }

  public async reorderCategories(
    items: readonly CategoryReorderItemInput[],
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly updatedCount: number }> {
    for (const item of items) {
      const catId = new mongoose.Types.ObjectId(item.id);
      if (item.parentCategoryId !== undefined) {
        if (item.parentCategoryId !== null) {
          const nextParentId = new mongoose.Types.ObjectId(item.parentCategoryId);
          await this.assertNoCircularHierarchy(catId, nextParentId);
        }
      }
    }

    for (const item of items) {
      const updateSet: Record<string, unknown> = { displayOrder: item.displayOrder };
      if (item.parentCategoryId !== undefined) {
        updateSet['parentCategory'] = item.parentCategoryId
          ? new mongoose.Types.ObjectId(item.parentCategoryId)
          : null;
      }
      await CategoryModel.updateOne(
        { _id: new mongoose.Types.ObjectId(item.id) },
        { $set: updateSet },
      ).exec();
    }

    analyticsCache.clear();
    publicCatalogCache.invalidateCategories();
    await recordSecurityAuditEvent(req, {
      eventType: 'category_reordered',
      actorUserId: actor.id,
      action: 'admin_reorder_categories',
      targetResource: 'categories:reorder',
      outcome: 'success',
      reason: `Reordered ${items.length} categories`,
    });

    return { updatedCount: items.length };
  }

  public async uploadCategoryMedia(
    rawCategoryId: string,
    target: 'image' | 'banner',
    file: { readonly originalName: string; readonly mimeType: string; readonly buffer: Buffer },
    alt: string | undefined,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminCategoryDto> {
    const id = assertValidObjectId(rawCategoryId, 'categoryId');
    const doc = await CategoryModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Category not found.');
    }

    const validated = validateCatalogImageBuffer({
      originalName: file.originalName,
      declaredMimeType: file.mimeType,
      buffer: file.buffer,
    });

    const stored = await localStorageProvider.saveCategoryMedia(validated);
    const oldPublicId = target === 'banner' ? doc.bannerImage?.publicId : doc.image?.publicId;

    const mediaPayload: CategoryImage = {
      url: stored.publicUrl,
      publicId: stored.storageKey,
      alt: alt?.trim() || `${doc.name} ${target}`,
    };

    if (target === 'banner') {
      doc.bannerImage = mediaPayload;
    } else {
      doc.image = mediaPayload;
    }

    await doc.save();
    publicCatalogCache.invalidateCategories();

    if (oldPublicId && oldPublicId.startsWith('categories/')) {
      await localStorageProvider.deleteObject(oldPublicId).catch(() => undefined);
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'category_media_updated',
      actorUserId: actor.id,
      action: 'admin_upload_category_media',
      targetResource: `category:${doc._id.toString()}`,
      outcome: 'success',
      reason: `Updated category ${target} image`,
    });

    return this.buildSingleDto(doc.toObject());
  }

  public async deleteCategory(
    rawCategoryId: string,
    options: { readonly mode: 'archive' | 'delete'; readonly reassignToCategoryId: string | null },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<{ readonly deletedId: string; readonly mode: 'archive' | 'delete' }> {
    const id = assertValidObjectId(rawCategoryId, 'categoryId');
    const doc = await CategoryModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Category not found.');
    }

    if (options.reassignToCategoryId) {
      const targetId = assertValidObjectId(options.reassignToCategoryId, 'reassignToCategoryId');
      if (targetId.equals(id)) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Cannot reassign items to the category being removed.',
        );
      }
      const targetDoc = await CategoryModel.findById(targetId).select('_id isArchived').lean();
      if (!targetDoc || targetDoc.isArchived) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Reassignment target category does not exist or is archived.',
        );
      }
      await this.assertNoCircularHierarchy(id, targetId);

      const childIds = await CategoryModel.find({ parentCategory: id }).select('_id').lean();
      if (childIds.length > 0) {
        await CategoryModel.updateMany(
          { parentCategory: id },
          { $set: { parentCategory: targetId } },
        ).exec();
        await CategoryModel.updateOne(
          { _id: targetId },
          { $addToSet: { subcategories: { $each: childIds.map((c) => c._id) } } },
        ).exec();
      }
      await ProductModel.updateMany({ category: id }, { $set: { category: targetId } }).exec();
    }

    if (options.mode === 'archive') {
      doc.status = 'inactive';
      doc.isArchived = true;
      doc.archivedAt = new Date();
      await doc.save();

      analyticsCache.clear();
      publicCatalogCache.invalidateCategories();
      await recordSecurityAuditEvent(req, {
        eventType: 'category_deleted',
        actorUserId: actor.id,
        action: 'admin_archive_category',
        targetResource: `category:${id.toString()}`,
        outcome: 'success',
        reason: `Archived category "${doc.name}"`,
      });

      return { deletedId: id.toString(), mode: 'archive' };
    }

    const [childCount, productCount] = await Promise.all([
      CategoryModel.countDocuments({ parentCategory: id }).exec(),
      ProductModel.countDocuments({ category: id }).exec(),
    ]);

    if (childCount > 0 || productCount > 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cannot permanently delete "${doc.name}" because ${childCount} child categor${childCount === 1 ? 'y' : 'ies'} and ${productCount} product(s) are attached. Reassign them or archive the category instead.`,
        [{ field: 'category', message: 'CATEGORY_IN_USE' }],
      );
    }

    if (doc.parentCategory) {
      await CategoryModel.updateOne(
        { _id: doc.parentCategory },
        { $pull: { subcategories: doc._id } },
      ).exec();
    }

    if (doc.image?.publicId?.startsWith('categories/')) {
      await localStorageProvider.deleteObject(doc.image.publicId).catch(() => undefined);
    }
    if (doc.bannerImage?.publicId?.startsWith('categories/')) {
      await localStorageProvider.deleteObject(doc.bannerImage.publicId).catch(() => undefined);
    }

    await CategoryModel.deleteOne({ _id: id }).exec();
    analyticsCache.clear();
    publicCatalogCache.invalidateCategories();

    await recordSecurityAuditEvent(req, {
      eventType: 'category_deleted',
      actorUserId: actor.id,
      action: 'admin_delete_category',
      targetResource: `category:${id.toString()}`,
      outcome: 'success',
      reason: `Deleted category "${doc.name}"`,
    });

    return { deletedId: id.toString(), mode: 'delete' };
  }

  private async assertNoCircularHierarchy(
    categoryId: Types.ObjectId,
    candidateParentId: Types.ObjectId,
  ): Promise<void> {
    let cursor: Types.ObjectId | null = candidateParentId;
    const visited = new Set<string>([categoryId.toString()]);
    let depth = 0;

    while (cursor && depth < 32) {
      const key = cursor.toString();
      if (visited.has(key)) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Circular category hierarchy detected: a category cannot become an ancestor of itself.',
          [{ field: 'parentCategoryId', message: 'CIRCULAR_CATEGORY_HIERARCHY' }],
        );
      }
      visited.add(key);

      const parentDoc = (await CategoryModel.findById(cursor)
        .select('parentCategory isArchived')
        .lean()) as { parentCategory?: Types.ObjectId | null; isArchived?: boolean } | null;
      if (!parentDoc) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Referenced parent category does not exist.');
      }
      if (parentDoc.isArchived) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Cannot nest under an archived parent category.',
        );
      }

      cursor = parentDoc.parentCategory ?? null;
      depth += 1;
    }
  }

  private async buildSingleDto(
    doc: Pick<
      ICategoryDocument,
      | '_id'
      | 'name'
      | 'slug'
      | 'description'
      | 'image'
      | 'bannerImage'
      | 'parentCategory'
      | 'status'
      | 'isArchived'
      | 'archivedAt'
      | 'displayOrder'
      | 'seo'
      | 'createdAt'
      | 'updatedAt'
    >,
  ): Promise<AdminCategoryDto> {
    const [parentDoc, productCount, directChildCount] = await Promise.all([
      doc.parentCategory ? CategoryModel.findById(doc.parentCategory).select('name').lean() : null,
      ProductModel.countDocuments({ category: doc._id }).exec(),
      CategoryModel.countDocuments({ parentCategory: doc._id }).exec(),
    ]);

    const seo: CategorySeo = {
      title: doc.seo?.title ?? doc.name,
      description: doc.seo?.description ?? doc.description ?? '',
    };

    return {
      id: String(doc._id),
      name: doc.name,
      slug: doc.slug,
      description: doc.description ?? '',
      image: {
        url: doc.image?.url ?? '/images/categories/electronics.svg',
        publicId: doc.image?.publicId ?? '',
        alt: doc.image?.alt ?? doc.name,
      },
      bannerImage: doc.bannerImage
        ? {
            url: doc.bannerImage.url,
            publicId: doc.bannerImage.publicId ?? '',
            alt: doc.bannerImage.alt ?? doc.name,
          }
        : null,
      parentCategoryId: doc.parentCategory ? String(doc.parentCategory) : null,
      parentCategoryName: parentDoc?.name ?? null,
      status: doc.status,
      isArchived: Boolean(doc.isArchived),
      archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
      displayOrder: doc.displayOrder ?? 0,
      seo,
      productCount,
      directChildCount,
      subcategories: [],
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }
}

export const adminCategoryService = new AdminCategoryService();
