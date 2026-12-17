import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import type { ProductImageAsset } from '../../../modules/products/types/product.types';
import {
  PRODUCT_MAX_IMAGES,
  validateProductImageBuffer,
  type ValidatedImageFile,
} from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { assertValidObjectId } from '../../../utils/object-id.util';
import { analyticsCache } from '../../admin-analytics/utils/analytics-cache.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL } from '../config/product-admin-rules.config';
import type { AdminProductDetailDto } from '../types/admin-product.types';
import { adminProductService } from './admin-product.service';

export interface UploadedProductFileInput {
  readonly originalName: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

export interface ProductImageMetaPatch {
  readonly alt?: string;
  readonly caption?: string;
}

function toPlainImage(img: ProductImageAsset): ProductImageAsset {
  const maybeSubdoc = img as unknown as { toObject?: () => ProductImageAsset };
  return typeof maybeSubdoc.toObject === 'function' ? maybeSubdoc.toObject() : { ...img };
}

function getImageIdentifier(img: ProductImageAsset): string {
  return img.id || img.publicId || img.url;
}

function flattenOrderedImages(
  mainImage: ProductImageAsset,
  galleryImages: readonly ProductImageAsset[],
): ProductImageAsset[] {
  const realImages: ProductImageAsset[] = [];
  if (mainImage.url && mainImage.url !== DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL) {
    realImages.push(toPlainImage(mainImage));
  }
  for (const g of galleryImages) {
    realImages.push(toPlainImage(g));
  }
  return realImages.map((img, idx) => ({
    ...img,
    id: getImageIdentifier(img),
    order: idx,
  }));
}

function assignNormalizedImages(list: readonly ProductImageAsset[]): {
  readonly mainImage: ProductImageAsset;
  readonly galleryImages: ProductImageAsset[];
} {
  const normalized: ProductImageAsset[] = list.map((raw, idx) => {
    const img = toPlainImage(raw);
    return {
      ...img,
      id: getImageIdentifier(img),
      order: idx,
    };
  });
  const first = normalized[0];
  if (!first) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'At least one image is required.');
  }
  return {
    mainImage: first,
    galleryImages: normalized.slice(1),
  };
}

export class AdminProductImageService {
  public async uploadImages(
    rawProductId: string,
    files: readonly UploadedProductFileInput[],
    options: { readonly altTexts?: readonly string[]; readonly captions?: readonly string[] },
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    if (!files || files.length === 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'At least one image file is required.');
    }

    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const currentImages = flattenOrderedImages(doc.mainImage, doc.galleryImages ?? []);
    if (currentImages.length + files.length > PRODUCT_MAX_IMAGES) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Product cannot have more than ${PRODUCT_MAX_IMAGES} images.`,
      );
    }

    const validated: ValidatedImageFile[] = files.map((file) =>
      validateProductImageBuffer({
        originalName: file.originalName,
        declaredMimeType: file.mimeType,
        buffer: file.buffer,
      }),
    );

    const savedKeys: string[] = [];
    const uploadedAssets: ProductImageAsset[] = [];

    try {
      for (let i = 0; i < validated.length; i += 1) {
        const val = validated[i];
        if (!val) {
          continue;
        }
        const stored = await localStorageProvider.saveProductMedia({
          buffer: val.buffer,
          extension: val.extension,
          mimeType: val.mimeType,
        });
        savedKeys.push(stored.storageKey);

        const imgId = `img-${crypto.randomUUID().slice(0, 12)}`;
        const customAlt = options.altTexts?.[i]?.trim().slice(0, 180);
        const customCaption = options.captions?.[i]?.trim().slice(0, 200) ?? '';
        uploadedAssets.push({
          id: imgId,
          url: stored.publicUrl,
          publicId: imgId,
          alt: customAlt && customAlt.length > 0 ? customAlt : doc.name,
          caption: customCaption,
          thumbnailUrl: stored.publicUrl,
          storageKey: stored.storageKey,
          storageProvider: stored.storageProvider,
          width: 800,
          height: 800,
          order: currentImages.length + i,
          metadata: {
            format: val.mimeType,
            bytes: stored.sizeBytes,
          },
        });
      }

      const assigned = assignNormalizedImages([...currentImages, ...uploadedAssets]);
      doc.mainImage = assigned.mainImage;
      doc.galleryImages = assigned.galleryImages;
      doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
      await doc.save();
    } catch (error) {
      await Promise.all(savedKeys.map((k) => localStorageProvider.deleteObject(k)));
      throw error;
    }

    analyticsCache.clear();
    publicCatalogCache.invalidateProducts();
    await recordSecurityAuditEvent(req, {
      eventType: 'product_images_updated',
      actorUserId: actor.id,
      action: `upload_product_images:${doc.sku} (+${uploadedAssets.length})`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/images`,
      outcome: 'success',
      reason: `Uploaded ${uploadedAssets.length} validated product images`,
    });

    return adminProductService.getProductById(doc._id.toString(), actor);
  }

  public async setPrimaryImage(
    rawProductId: string,
    imageId: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const all = flattenOrderedImages(doc.mainImage, doc.galleryImages ?? []);
    const targetIdx = all.findIndex((img) => getImageIdentifier(img) === imageId);
    const chosen = targetIdx >= 0 ? all[targetIdx] : undefined;
    if (!chosen) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product image not found.');
    }

    const assigned = assignNormalizedImages([chosen, ...all.filter((_, idx) => idx !== targetIdx)]);
    doc.mainImage = assigned.mainImage;
    doc.galleryImages = assigned.galleryImages;
    doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();
    publicCatalogCache.invalidateProducts();

    await recordSecurityAuditEvent(req, {
      eventType: 'product_images_updated',
      actorUserId: actor.id,
      action: `set_primary_image:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/images/${imageId}/primary`,
      outcome: 'success',
      reason: `Promoted image ${imageId} as primary image`,
    });

    return adminProductService.getProductById(doc._id.toString(), actor);
  }

  public async reorderImages(
    rawProductId: string,
    orderedIds: readonly string[],
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const all = flattenOrderedImages(doc.mainImage, doc.galleryImages ?? []);
    const uniqueOrder = Array.from(new Set(orderedIds.map((x) => x.trim()).filter(Boolean)));
    const byId = new Map(all.map((img) => [getImageIdentifier(img), img]));

    const nextList: ProductImageAsset[] = [];
    for (const key of uniqueOrder) {
      const hit = byId.get(key);
      if (!hit) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Unknown image identifier "${key}" in reorder list.`,
        );
      }
      nextList.push(hit);
      byId.delete(key);
    }
    for (const remaining of byId.values()) {
      nextList.push(remaining);
    }

    if (nextList.length === 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Product has no uploaded images to reorder.');
    }

    const assigned = assignNormalizedImages(nextList);
    doc.mainImage = assigned.mainImage;
    doc.galleryImages = assigned.galleryImages;
    doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();
    publicCatalogCache.invalidateProducts();

    await recordSecurityAuditEvent(req, {
      eventType: 'product_images_updated',
      actorUserId: actor.id,
      action: `reorder_images:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/images/reorder`,
      outcome: 'success',
      reason: `Reordered ${nextList.length} product images`,
    });

    return adminProductService.getProductById(doc._id.toString(), actor);
  }

  public async updateImageOrReplace(
    rawProductId: string,
    imageId: string,
    patch: ProductImageMetaPatch,
    replacementFile: UploadedProductFileInput | null,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const all = flattenOrderedImages(doc.mainImage, doc.galleryImages ?? []);
    const targetIdx = all.findIndex((img) => getImageIdentifier(img) === imageId);
    const existing = targetIdx >= 0 ? all[targetIdx] : undefined;
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product image not found.');
    }

    let updatedAsset: ProductImageAsset = {
      ...existing,
      alt: patch.alt !== undefined ? patch.alt.trim().slice(0, 180) || existing.alt : existing.alt,
      caption:
        patch.caption !== undefined ? patch.caption.trim().slice(0, 200) : (existing.caption ?? ''),
    };

    const oldStorageKey = existing.storageKey;
    let newlySavedKey: string | null = null;

    if (replacementFile) {
      const validated = validateProductImageBuffer({
        originalName: replacementFile.originalName,
        declaredMimeType: replacementFile.mimeType,
        buffer: replacementFile.buffer,
      });
      const stored = await localStorageProvider.saveProductMedia({
        buffer: validated.buffer,
        extension: validated.extension,
        mimeType: validated.mimeType,
      });
      newlySavedKey = stored.storageKey;

      updatedAsset = {
        ...updatedAsset,
        url: stored.publicUrl,
        thumbnailUrl: stored.publicUrl,
        storageKey: stored.storageKey,
        storageProvider: stored.storageProvider,
        metadata: {
          format: stored.mimeType,
          bytes: stored.sizeBytes,
        },
      };
    }

    try {
      all[targetIdx] = updatedAsset;
      const assigned = assignNormalizedImages(all);
      doc.mainImage = assigned.mainImage;
      doc.galleryImages = assigned.galleryImages;
      doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
      await doc.save();
      publicCatalogCache.invalidateProducts();
    } catch (err) {
      if (newlySavedKey) {
        await localStorageProvider.deleteObject(newlySavedKey);
      }
      throw err;
    }

    if (replacementFile && oldStorageKey && oldStorageKey !== updatedAsset.storageKey) {
      const stillUsed = await ProductModel.exists({
        $or: [
          { 'mainImage.storageKey': oldStorageKey },
          { 'galleryImages.storageKey': oldStorageKey },
        ],
      });
      if (!stillUsed) {
        await localStorageProvider.deleteObject(oldStorageKey);
      }
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'product_images_updated',
      actorUserId: actor.id,
      action: `${replacementFile ? 'replace' : 'update'}_image:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/images/${imageId}`,
      outcome: 'success',
      reason: `${replacementFile ? 'Replaced image file' : 'Updated image metadata'} for ${imageId}`,
    });

    return adminProductService.getProductById(doc._id.toString(), actor);
  }

  public async deleteImage(
    rawProductId: string,
    imageId: string,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<AdminProductDetailDto> {
    const id = assertValidObjectId(rawProductId, 'productId');
    const doc = await ProductModel.findById(id).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found.');
    }

    const all = flattenOrderedImages(doc.mainImage, doc.galleryImages ?? []);
    const targetIdx = all.findIndex((img) => getImageIdentifier(img) === imageId);
    const removed = targetIdx >= 0 ? all[targetIdx] : undefined;
    if (!removed) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product image not found.');
    }

    if (all.length === 1 && doc.publicationStatus === 'published') {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Cannot delete the last remaining image of a published product. Upload a replacement or unpublish first.',
      );
    }

    const remaining = all.filter((_, idx) => idx !== targetIdx);

    if (remaining.length === 0) {
      doc.mainImage = {
        id: 'placeholder-draft',
        url: DEFAULT_DRAFT_PLACEHOLDER_IMAGE_URL,
        publicId: 'placeholder-draft',
        alt: doc.name,
        caption: '',
        width: 400,
        height: 400,
        order: 0,
      };
      doc.galleryImages = [];
    } else {
      const assigned = assignNormalizedImages(remaining);
      doc.mainImage = assigned.mainImage;
      doc.galleryImages = assigned.galleryImages;
    }

    doc.lastModifiedBy = new mongoose.Types.ObjectId(actor.id);
    await doc.save();
    publicCatalogCache.invalidateProducts();

    if (removed.storageKey) {
      const stillUsed = await ProductModel.exists({
        $or: [
          { 'mainImage.storageKey': removed.storageKey },
          { 'galleryImages.storageKey': removed.storageKey },
        ],
      });
      if (!stillUsed) {
        await localStorageProvider.deleteObject(removed.storageKey);
      }
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'product_images_updated',
      actorUserId: actor.id,
      action: `delete_product_image:${doc.sku}`,
      targetResource: `/api/v1/admin/products/${doc._id.toString()}/images/${imageId}`,
      outcome: 'success',
      reason: `Removed image ${imageId} from product ${doc.sku}`,
    });

    return adminProductService.getProductById(doc._id.toString(), actor);
  }
}

export const adminProductImageService = new AdminProductImageService();
