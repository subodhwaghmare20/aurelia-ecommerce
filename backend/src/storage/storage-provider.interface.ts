export type StorageProviderType = 'local-dev' | 's3' | 'cloudinary';

export interface StoredObjectResult {
  readonly storageProvider: StorageProviderType;
  readonly storageKey: string;
  readonly publicUrl: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export type PrivateAttachmentBucket = 'support' | 'returns' | 'inspections';

export interface PrivateStoredObjectResult {
  readonly storageProvider: StorageProviderType;
  readonly storageKey: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export interface StorageProvider {
  readonly providerName: StorageProviderType;
  saveAvatar(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  saveReviewMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  saveProductMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  saveCategoryMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  saveBrandMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  savePromotionMedia(input: {
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp';
    readonly mimeType: string;
  }): Promise<StoredObjectResult>;
  savePrivateAttachment(input: {
    readonly bucket: PrivateAttachmentBucket;
    readonly buffer: Buffer;
    readonly extension: '.jpg' | '.png' | '.webp' | '.pdf';
    readonly mimeType: string;
  }): Promise<PrivateStoredObjectResult>;
  readPrivateAttachment(storageKey: string): Promise<Buffer>;
  deletePrivateAttachment(storageKey: string): Promise<void>;
  deleteObject(storageKey: string): Promise<void>;
}
