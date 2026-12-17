import path from 'node:path';
import { envConfig } from '../config/env.config';
import { HTTP_STATUS } from '../constants/http-status.constants';
import { ApiError } from '../utils/api-error.util';

export const PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const REVIEW_IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const REVIEW_MAX_IMAGES = 5;
export const PRODUCT_IMAGE_MAX_BYTES = envConfig.mediaProductImageMaxBytes;
export const PRODUCT_MAX_IMAGES = envConfig.mediaMaxProductImages;

export type AllowedAvatarExtension = '.jpg' | '.png' | '.webp';
export type AllowedAvatarMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ValidatedImageFile {
  readonly buffer: Buffer;
  readonly mimeType: AllowedAvatarMime;
  readonly extension: AllowedAvatarExtension;
}

const MIME_TO_EXTENSIONS: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

function detectMagicSignature(buffer: Buffer): {
  readonly mimeType: AllowedAvatarMime;
  readonly extension: AllowedAvatarExtension;
} | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }

  // WEBP: "RIFF" .... "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mimeType: 'image/webp', extension: '.webp' };
  }

  return null;
}

function validateUploadedImageBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
  readonly maxBytes: number;
  readonly label: string;
}): ValidatedImageFile {
  if (!input.buffer || input.buffer.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Uploaded image file is empty');
  }

  if (input.buffer.length > input.maxBytes) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${input.label} exceeds the maximum size limit of ${input.maxBytes / (1024 * 1024)} MB`,
    );
  }

  const ext = path.extname(input.originalName || '').toLowerCase();
  const normalizedMime = (input.declaredMimeType || '').toLowerCase().trim();
  const allowedExts = MIME_TO_EXTENSIONS[normalizedMime];
  if (!allowedExts || !allowedExts.includes(ext)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Unsupported image format. Only JPG, PNG, and WebP images are permitted.',
    );
  }

  const detected = detectMagicSignature(input.buffer);
  if (!detected || detected.mimeType !== normalizedMime) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Uploaded file signature does not match a valid JPG, PNG, or WebP image.',
    );
  }

  return {
    buffer: input.buffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
  };
}

export function validateProfileImageBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
}): ValidatedImageFile {
  return validateUploadedImageBuffer({
    ...input,
    maxBytes: PROFILE_IMAGE_MAX_BYTES,
    label: 'Profile image',
  });
}

export function validateReviewImageBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
}): ValidatedImageFile {
  return validateUploadedImageBuffer({
    ...input,
    maxBytes: REVIEW_IMAGE_MAX_BYTES,
    label: 'Review image',
  });
}

export function validateProductImageBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
}): ValidatedImageFile {
  return validateUploadedImageBuffer({
    ...input,
    maxBytes: PRODUCT_IMAGE_MAX_BYTES,
    label: 'Product image',
  });
}

export const CATALOG_IMAGE_MAX_BYTES = 3 * 1024 * 1024; // 3 MB
export const PRIVATE_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const SUPPORT_MAX_ATTACHMENTS = 5;
export const RETURN_MAX_EVIDENCE_IMAGES = 5;
export const INSPECTION_MAX_EVIDENCE_IMAGES = 5;

export type AllowedAttachmentExtension = '.jpg' | '.png' | '.webp' | '.pdf';
export type AllowedAttachmentMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export interface ValidatedPrivateAttachment {
  readonly buffer: Buffer;
  readonly mimeType: AllowedAttachmentMime;
  readonly extension: AllowedAttachmentExtension;
}

export function validateCatalogImageBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
}): ValidatedImageFile {
  return validateUploadedImageBuffer({
    ...input,
    maxBytes: CATALOG_IMAGE_MAX_BYTES,
    label: 'Catalog image',
  });
}

function detectPrivateAttachmentSignature(
  buffer: Buffer,
  allowPdf: boolean,
): {
  readonly mimeType: AllowedAttachmentMime;
  readonly extension: AllowedAttachmentExtension;
} | null {
  const imageSig = detectMagicSignature(buffer);
  if (imageSig) {
    return imageSig;
  }
  if (
    allowPdf &&
    buffer.length >= 5 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d // -
  ) {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }
  return null;
}

export function validatePrivateAttachmentBuffer(input: {
  readonly originalName: string;
  readonly declaredMimeType: string;
  readonly buffer: Buffer;
  readonly allowPdf?: boolean;
  readonly label?: string;
}): ValidatedPrivateAttachment {
  const label = input.label ?? 'Attachment';
  const allowPdf = input.allowPdf ?? false;
  if (!input.buffer || input.buffer.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `${label} file is empty`);
  }
  if (input.buffer.length > PRIVATE_ATTACHMENT_MAX_BYTES) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${label} exceeds the maximum size limit of ${PRIVATE_ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB`,
    );
  }

  const ext = path.extname(input.originalName || '').toLowerCase();
  const normalizedMime = (input.declaredMimeType || '').toLowerCase().trim();
  const permittedMap: Readonly<Record<string, readonly string[]>> = allowPdf
    ? {
        ...MIME_TO_EXTENSIONS,
        'application/pdf': ['.pdf'],
      }
    : MIME_TO_EXTENSIONS;

  const allowedExts = permittedMap[normalizedMime];
  if (!allowedExts || !allowedExts.includes(ext)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      allowPdf
        ? 'Unsupported attachment format. Only JPG, PNG, WebP images and PDF documents are permitted.'
        : 'Unsupported evidence format. Only JPG, PNG, and WebP images are permitted.',
    );
  }

  const detected = detectPrivateAttachmentSignature(input.buffer, allowPdf);
  if (!detected || detected.mimeType !== normalizedMime) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `${label} content signature does not match a valid permitted file format.`,
    );
  }

  return {
    buffer: input.buffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
  };
}
