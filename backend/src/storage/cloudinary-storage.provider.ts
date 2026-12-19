import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { envConfig } from '../config/env.config';
import { logger } from '../utils/logger.util';
import type {
  PrivateAttachmentBucket,
  PrivateStoredObjectResult,
  StorageProvider,
  StoredObjectResult,
} from './storage-provider.interface';

const LOG_CONTEXT = 'CloudinaryStorageProvider';

function parsePrivateStorageKey(storageKey: string): {
  readonly resourceType: 'image' | 'raw';
  readonly format: string;
  readonly publicId: string;
} {
  const trimmed = storageKey.trim();
  const firstColon = trimmed.indexOf(':');
  const secondColon = firstColon >= 0 ? trimmed.indexOf(':', firstColon + 1) : -1;
  if (firstColon > 0 && secondColon > firstColon + 1) {
    const rawType = trimmed.slice(0, firstColon);
    const format = trimmed.slice(firstColon + 1, secondColon);
    const publicId = trimmed.slice(secondColon + 1);
    return {
      resourceType: rawType === 'raw' ? 'raw' : 'image',
      format: format || 'bin',
      publicId,
    };
  }
  return {
    resourceType: trimmed.toLowerCase().endsWith('.pdf') ? 'raw' : 'image',
    format: trimmed.split('.').pop() || 'png',
    publicId: trimmed,
  };
}

/**
 * Persistent cloud media storage adapter backed by Cloudinary (supports free-tier quotas).
 * Public catalog/profile/review images use standard HTTPS delivery URLs;
 * support/returns/inspection attachments use `type: 'authenticated'` private assets.
 */
export class CloudinaryStorageProvider implements StorageProvider {
  public readonly providerName = 'cloudinary' as const;
  private configured = false;

  private ensureConfigured(): void {
    if (this.configured) {
      return;
    }
    if (
      !envConfig.cloudinaryCloudName ||
      !envConfig.cloudinaryApiKey ||
      !envConfig.cloudinaryApiSecret
    ) {
      throw new Error(
        'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured.',
      );
    }
    cloudinary.config({
      cloud_name: envConfig.cloudinaryCloudName,
      api_key: envConfig.cloudinaryApiKey,
      api_secret: envConfig.cloudinaryApiSecret,
      secure: true,
    });
    this.configured = true;
  }

  private async uploadBuffer(input: {
    readonly subfolder: string;
    readonly prefix: string;
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly resourceType: 'image' | 'raw';
    readonly deliveryType: 'upload' | 'authenticated';
    readonly format?: string;
  }): Promise<{ readonly secureUrl: string; readonly publicId: string; readonly format: string }> {
    this.ensureConfigured();
    const baseFolder = envConfig.cloudinaryFolder.replace(/^\/+|\/+$/g, '') || 'aurelia-commerce';
    const folder = `${baseFolder}/${input.subfolder}`;
    const publicId = `${input.prefix}-${crypto.randomUUID()}`;

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: publicId,
          resource_type: input.resourceType,
          type: input.deliveryType,
          overwrite: false,
          ...(input.format ? { format: input.format } : {}),
        },
        (error, result) => {
          if (error || !result?.secure_url || !result.public_id) {
            reject(
              new Error(error?.message || 'Cloudinary upload did not return a valid asset URL.'),
            );
            return;
          }
          resolve({
            secureUrl: result.secure_url,
            publicId: result.public_id,
            format: result.format || input.format || 'png',
          });
        },
      );
      uploadStream.end(input.buffer);
    });
  }

  private async savePublicImage(
    subfolder: string,
    prefix: string,
    input: {
      readonly buffer: Buffer;
      readonly extension: '.jpg' | '.png' | '.webp';
      readonly mimeType: string;
    },
  ): Promise<StoredObjectResult> {
    const uploaded = await this.uploadBuffer({
      subfolder,
      prefix,
      buffer: input.buffer,
      mimeType: input.mimeType,
      resourceType: 'image',
      deliveryType: 'upload',
      format: input.extension.replace(/^\./, ''),
    });

    return {
      storageProvider: this.providerName,
      storageKey: uploaded.publicId,
      publicUrl: uploaded.secureUrl,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public saveAvatar(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('avatars', 'avatar', input);
  }

  public saveReviewMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('reviews', 'review', input);
  }

  public saveProductMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('products', 'product', input);
  }

  public saveCategoryMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('categories', 'category', input);
  }

  public saveBrandMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('brands', 'brand', input);
  }

  public savePromotionMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    return this.savePublicImage('promotions', 'promo', input);
  }

  public async savePrivateAttachment(input: {
    readonly bucket: PrivateAttachmentBucket;
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp' | '.pdf';
    readonly mimeType: string;
  }): Promise<PrivateStoredObjectResult> {
    const resourceType = input.extension === '.pdf' ? 'raw' : 'image';
    const format = input.extension.replace(/^\./, '');
    const uploaded = await this.uploadBuffer({
      subfolder: `private/${input.bucket}`,
      prefix: input.bucket,
      buffer: input.buffer,
      mimeType: input.mimeType,
      resourceType,
      deliveryType: 'authenticated',
      format,
    });

    return {
      storageProvider: this.providerName,
      storageKey: `${resourceType}:${uploaded.format}:${uploaded.publicId}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async readPrivateAttachment(storageKey: string): Promise<Buffer> {
    this.ensureConfigured();
    const parsed = parsePrivateStorageKey(storageKey);
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const signedUrl = cloudinary.utils.private_download_url(parsed.publicId, parsed.format, {
      resource_type: parsed.resourceType,
      type: 'authenticated',
      expires_at: expiresAt,
    });

    const response = await fetch(signedUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch private Cloudinary asset (${response.status}).`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  public async deletePrivateAttachment(storageKey: string): Promise<void> {
    this.ensureConfigured();
    const parsed = parsePrivateStorageKey(storageKey);
    try {
      await cloudinary.uploader.destroy(parsed.publicId, {
        resource_type: parsed.resourceType,
        type: 'authenticated',
        invalidate: true,
      });
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Failed removing Cloudinary private asset: ${String(error)}`);
    }
  }

  public async deleteObject(storageKey: string): Promise<void> {
    const trimmed = storageKey.trim();
    if (!trimmed) {
      return;
    }
    this.ensureConfigured();
    try {
      await cloudinary.uploader.destroy(trimmed, {
        resource_type: 'image',
        type: 'upload',
        invalidate: true,
      });
    } catch (error) {
      logger.warn(LOG_CONTEXT, `Failed removing Cloudinary asset: ${String(error)}`);
    }
  }
}

export const cloudinaryStorageProvider = new CloudinaryStorageProvider();
