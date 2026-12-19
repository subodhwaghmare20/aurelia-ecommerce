import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { envConfig } from '../config/env.config';
import { logger } from '../utils/logger.util';
import { cloudinaryStorageProvider } from './cloudinary-storage.provider';
import type {
  PrivateAttachmentBucket,
  PrivateStoredObjectResult,
  StorageProvider,
  StoredObjectResult,
} from './storage-provider.interface';

const LOG_CONTEXT = 'LocalStorageProvider';

/**
 * Local development filesystem storage adapter.
 * Intended strictly for single-node local development; production deployments should
 * swap in an external object storage provider (e.g., S3 / GCS / R2) via StorageProvider.
 */
export class LocalStorageProvider implements StorageProvider {
  public readonly providerName = 'local-dev' as const;
  private useCloudinary(): boolean {
    return envConfig.mediaStorageProvider === 'cloudinary';
  }
  private readonly baseUploadDir: string;
  private readonly avatarsDir: string;
  private readonly reviewsDir: string;
  private readonly productsDir: string;
  private readonly categoriesDir: string;
  private readonly brandsDir: string;
  private readonly promotionsDir: string;
  private readonly privateBaseDir: string;
  private readonly privateSupportDir: string;
  private readonly privateReturnsDir: string;
  private readonly privateInspectionsDir: string;

  constructor(rootDir: string = path.resolve(process.cwd(), 'uploads')) {
    this.baseUploadDir = path.resolve(rootDir);
    this.avatarsDir = path.resolve(this.baseUploadDir, 'avatars');
    this.reviewsDir = path.resolve(this.baseUploadDir, 'reviews');
    this.productsDir = path.resolve(this.baseUploadDir, 'products');
    this.categoriesDir = path.resolve(this.baseUploadDir, 'categories');
    this.brandsDir = path.resolve(this.baseUploadDir, 'brands');
    this.promotionsDir = path.resolve(this.baseUploadDir, 'promotions');
    this.privateBaseDir = path.resolve(path.dirname(this.baseUploadDir), 'private-uploads');
    this.privateSupportDir = path.resolve(this.privateBaseDir, 'support');
    this.privateReturnsDir = path.resolve(this.privateBaseDir, 'returns');
    this.privateInspectionsDir = path.resolve(this.privateBaseDir, 'inspections');
  }

  public getBaseUploadDir(): string {
    return this.baseUploadDir;
  }

  public async saveAvatar(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.saveAvatar(input);
    }
    await fs.mkdir(this.avatarsDir, { recursive: true });

    const safeFileName = `avatar-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.avatarsDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.avatarsDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `avatars/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async saveReviewMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.saveReviewMedia(input);
    }
    await fs.mkdir(this.reviewsDir, { recursive: true });

    const safeFileName = `review-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.reviewsDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.reviewsDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `reviews/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async saveProductMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.saveProductMedia(input);
    }
    await fs.mkdir(this.productsDir, { recursive: true });

    const safeFileName = `product-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.productsDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.productsDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `products/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async saveCategoryMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.saveCategoryMedia(input);
    }
    await fs.mkdir(this.categoriesDir, { recursive: true });

    const safeFileName = `category-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.categoriesDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.categoriesDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `categories/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async saveBrandMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.saveBrandMedia(input);
    }
    await fs.mkdir(this.brandsDir, { recursive: true });

    const safeFileName = `brand-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.brandsDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.brandsDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `brands/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async savePromotionMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.savePromotionMedia(input);
    }
    await fs.mkdir(this.promotionsDir, { recursive: true });

    const safeFileName = `promo-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(this.promotionsDir, safeFileName);

    if (!resolvedTarget.startsWith(`${this.promotionsDir}${path.sep}`)) {
      throw new Error('Unsafe storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });

    const storageKey = `promotions/${safeFileName}`;
    return {
      storageProvider: this.providerName,
      storageKey,
      publicUrl: `/uploads/${storageKey}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async savePrivateAttachment(input: {
    readonly bucket: PrivateAttachmentBucket;
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp' | '.pdf';
    readonly mimeType: string;
  }): Promise<PrivateStoredObjectResult> {
    if (this.useCloudinary()) {
      return cloudinaryStorageProvider.savePrivateAttachment(input);
    }
    const bucketDir = this.resolvePrivateBucketDir(input.bucket);
    await fs.mkdir(bucketDir, { recursive: true });

    const safeFileName = `${input.bucket}-${crypto.randomUUID()}${input.extension}`;
    const resolvedTarget = path.resolve(bucketDir, safeFileName);
    if (!resolvedTarget.startsWith(`${bucketDir}${path.sep}`)) {
      throw new Error('Unsafe private storage path rejected');
    }

    await fs.writeFile(resolvedTarget, input.buffer, { flag: 'wx' });
    return {
      storageProvider: this.providerName,
      storageKey: `${input.bucket}/${safeFileName}`,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }

  public async readPrivateAttachment(storageKey: string): Promise<Buffer> {
    if (
      this.useCloudinary() &&
      (storageKey.startsWith('image:') || storageKey.startsWith('raw:'))
    ) {
      return cloudinaryStorageProvider.readPrivateAttachment(storageKey);
    }
    const resolved = this.resolvePrivateStoragePath(storageKey);
    return fs.readFile(resolved);
  }

  public async deletePrivateAttachment(storageKey: string): Promise<void> {
    if (
      this.useCloudinary() &&
      (storageKey.startsWith('image:') || storageKey.startsWith('raw:'))
    ) {
      await cloudinaryStorageProvider.deletePrivateAttachment(storageKey);
      return;
    }
    try {
      const resolved = this.resolvePrivateStoragePath(storageKey);
      await fs.unlink(resolved);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code && code !== 'ENOENT') {
        logger.warn(LOG_CONTEXT, `Failed removing private attachment: ${String(code)}`);
      }
    }
  }

  public signPrivateAttachmentQuery(input: {
    readonly storageKey: string;
    readonly resourceId: string;
    readonly ttlSeconds?: number;
  }): { readonly exp: number; readonly sig: string } {
    const exp = Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? 900);
    const payload = `${input.resourceId}:${input.storageKey}:${exp}`;
    const sig = crypto
      .createHmac('sha256', envConfig.jwtAccessSecret || 'private-attachment-secret')
      .update(payload)
      .digest('hex');
    return { exp, sig };
  }

  public verifyPrivateAttachmentSignature(input: {
    readonly storageKey: string;
    readonly resourceId: string;
    readonly exp: string | number;
    readonly sig: string;
  }): boolean {
    const expNum = typeof input.exp === 'number' ? input.exp : Number.parseInt(input.exp, 10);
    if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
      return false;
    }
    const payload = `${input.resourceId}:${input.storageKey}:${expNum}`;
    const expected = crypto
      .createHmac('sha256', envConfig.jwtAccessSecret || 'private-attachment-secret')
      .update(payload)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(input.sig || '', 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  private resolvePrivateBucketDir(bucket: PrivateAttachmentBucket): string {
    if (bucket === 'support') return this.privateSupportDir;
    if (bucket === 'returns') return this.privateReturnsDir;
    return this.privateInspectionsDir;
  }

  private resolvePrivateStoragePath(storageKey: string): string {
    const trimmed = storageKey.trim();
    if (!trimmed || trimmed.includes('..') || path.isAbsolute(trimmed)) {
      throw new Error('Unsafe private storage path');
    }
    const normalized = path.posix.normalize(trimmed);
    const bucket = normalized.split('/')[0] as PrivateAttachmentBucket;
    if (bucket !== 'support' && bucket !== 'returns' && bucket !== 'inspections') {
      throw new Error('Invalid private attachment bucket');
    }
    const expectedParent = this.resolvePrivateBucketDir(bucket);
    const resolvedTarget = path.resolve(this.privateBaseDir, normalized);
    if (!resolvedTarget.startsWith(`${expectedParent}${path.sep}`)) {
      throw new Error('Path traversal outside private storage rejected');
    }
    return resolvedTarget;
  }

  public async deleteObject(storageKey: string): Promise<void> {
    const trimmed = storageKey.trim();
    if (!trimmed || trimmed.includes('..') || path.isAbsolute(trimmed)) {
      return;
    }

    const normalized = path.posix.normalize(trimmed);
    const isAvatar = normalized.startsWith('avatars/');
    const isReview = normalized.startsWith('reviews/');
    const isProduct = normalized.startsWith('products/');
    const isCategory = normalized.startsWith('categories/');
    const isBrand = normalized.startsWith('brands/');
    const isPromotion = normalized.startsWith('promotions/');
    if (!isAvatar && !isReview && !isProduct && !isCategory && !isBrand && !isPromotion) {
      if (this.useCloudinary()) {
        await cloudinaryStorageProvider.deleteObject(trimmed);
      }
      return;
    }

    const expectedParent = isAvatar
      ? this.avatarsDir
      : isReview
        ? this.reviewsDir
        : isProduct
          ? this.productsDir
          : isCategory
            ? this.categoriesDir
            : isPromotion
              ? this.promotionsDir
              : this.brandsDir;
    const resolvedTarget = path.resolve(this.baseUploadDir, normalized);
    if (!resolvedTarget.startsWith(`${expectedParent}${path.sep}`)) {
      return;
    }

    try {
      await fs.unlink(resolvedTarget);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        logger.warn(LOG_CONTEXT, `Failed removing stored media object: ${String(code)}`);
      }
    }
  }
}

export const localStorageProvider = new LocalStorageProvider();
