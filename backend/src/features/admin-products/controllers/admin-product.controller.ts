import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { authorizationService } from '../../../authorization/services/authorization.service';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_MAX_IMAGES } from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminProductImageService } from '../services/admin-product-image.service';
import { adminProductService } from '../services/admin-product.service';
import {
  parseAdminProductListQuery,
  parseAdminProductWritePayload,
  parseBulkActionBody,
  parseDuplicateBody,
  parseStatusActionBody,
} from '../validators/admin-product.validator';

const productImagesUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PRODUCT_IMAGE_MAX_BYTES,
    files: PRODUCT_MAX_IMAGES,
  },
}).array('images', PRODUCT_MAX_IMAGES);

const singleProductImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PRODUCT_IMAGE_MAX_BYTES,
    files: 1,
  },
}).single('image');

export function handleProductImagesUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  productImagesUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Each product image must not exceed ${Math.round(PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024))} MB.`,
          ),
        );
        return;
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(
          new ApiError(
            HTTP_STATUS.BAD_REQUEST,
            `Maximum ${PRODUCT_MAX_IMAGES} images can be uploaded per request.`,
          ),
        );
        return;
      }
      next(new ApiError(HTTP_STATUS.BAD_REQUEST, `Image upload error: ${err.message}`));
      return;
    }
    next(err);
  });
}

export function handleSingleProductImageReplace(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  singleProductImageUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          err.code === 'LIMIT_FILE_SIZE'
            ? `Replacement image must not exceed ${Math.round(PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024))} MB.`
            : `Image replacement error: ${err.message}`,
        ),
      );
      return;
    }
    next(err);
  });
}

function readParam(val: string | string[] | undefined): string {
  if (typeof val === 'string') {
    return val;
  }
  return Array.isArray(val) ? (val[0] ?? '') : '';
}

function requireSubject(req: Request): AuthorizedSubject {
  const subject = buildAuthorizedSubject(req);
  if (!subject) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
  }
  return subject;
}

function parseArrayMeta(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => (typeof x === 'string' ? x : ''));
  }
  if (typeof raw === 'string') {
    if (raw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.map((x) => (typeof x === 'string' ? x : ''));
        }
      } catch {
        return [raw];
      }
    }
    return [raw];
  }
  return [];
}

export const adminProductController = {
  listProducts: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const query = parseAdminProductListQuery(req.query);
    const result = await adminProductService.listProducts(query, actor);
    sendSuccessResponse(res, result, 'Admin products fetched successfully', HTTP_STATUS.OK);
  },

  getProductById: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const product = await adminProductService.getProductById(
      readParam(req.params['productId']),
      actor,
    );
    sendSuccessResponse(res, { product }, 'Admin product fetched successfully', HTTP_STATUS.OK);
  },

  createProduct: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const allowCostPrice = authorizationService.hasAnyPermission(actor, [
      'products:cost_price:read',
      'products:manage',
      'products:update',
    ]);
    const payload = parseAdminProductWritePayload(req.body, { allowCostPrice, isCreate: true });
    const product = await adminProductService.createProduct(payload, actor, req);
    sendSuccessResponse(res, { product }, 'Product created successfully', HTTP_STATUS.CREATED);
  },

  updateProduct: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const allowCostPrice = authorizationService.hasAnyPermission(actor, [
      'products:cost_price:read',
      'products:manage',
      'products:update',
    ]);
    const payload = parseAdminProductWritePayload(req.body, { allowCostPrice, isCreate: false });
    const product = await adminProductService.updateProduct(
      readParam(req.params['productId']),
      payload,
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, 'Product updated successfully', HTTP_STATUS.OK);
  },

  updateProductStatus: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const action = parseStatusActionBody(req.body);

    if (action === 'archive') {
      if (!authorizationService.hasAnyPermission(actor, ['products:archive', 'products:manage'])) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Archiving products requires products:archive or products:manage permission.',
        );
      }
    } else if (action === 'publish' || action === 'unpublish' || action === 'activate') {
      if (!authorizationService.hasAnyPermission(actor, ['products:publish', 'products:manage'])) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Publishing/unpublishing requires products:publish or products:manage permission.',
        );
      }
    } else if (
      !authorizationService.hasAnyPermission(actor, ['products:update', 'products:manage'])
    ) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Insufficient permission to update product status.',
      );
    }

    const product = await adminProductService.updateStatus(
      readParam(req.params['productId']),
      action,
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, `Product ${action} action completed`, HTTP_STATUS.OK);
  },

  duplicateProduct: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const input = parseDuplicateBody(req.body);
    const product = await adminProductService.duplicateProduct(
      readParam(req.params['productId']),
      input,
      actor,
      req,
    );
    sendSuccessResponse(
      res,
      { product },
      'Product duplicated as draft successfully',
      HTTP_STATUS.CREATED,
    );
  },

  deleteProduct: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const outcome = await adminProductService.deleteProduct(
      readParam(req.params['productId']),
      actor,
      req,
    );
    sendSuccessResponse(res, outcome, outcome.message, HTTP_STATUS.OK);
  },

  bulkAction: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const input = parseBulkActionBody(req.body);

    if (input.action === 'delete') {
      if (!authorizationService.hasAnyPermission(actor, ['products:delete', 'products:manage'])) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Bulk delete requires products:delete permission.',
        );
      }
    } else if (input.action === 'archive') {
      if (!authorizationService.hasAnyPermission(actor, ['products:archive', 'products:manage'])) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Bulk archive requires products:archive permission.',
        );
      }
    } else {
      if (!authorizationService.hasAnyPermission(actor, ['products:publish', 'products:manage'])) {
        throw new ApiError(
          HTTP_STATUS.FORBIDDEN,
          'Bulk publish/unpublish requires products:publish permission.',
        );
      }
    }

    const result = await adminProductService.bulkAction(input, actor, req);
    sendSuccessResponse(res, result, 'Bulk product action completed', HTTP_STATUS.OK);
  },

  uploadImages: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const multerFiles = (req.files as Express.Multer.File[] | undefined) ?? [];
    const body = (req.body ?? {}) as Record<string, unknown>;
    const altTexts = parseArrayMeta(body['altTexts']);
    const captions = parseArrayMeta(body['captions']);

    const product = await adminProductImageService.uploadImages(
      readParam(req.params['productId']),
      multerFiles.map((f) => ({
        originalName: f.originalname,
        mimeType: f.mimetype,
        buffer: f.buffer,
      })),
      { altTexts, captions },
      actor,
      req,
    );

    sendSuccessResponse(res, { product }, 'Product images uploaded successfully', HTTP_STATUS.OK);
  },

  reorderImages: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body['imageIds'])) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'imageIds must be an array of image identifiers.',
      );
    }
    const imageIds = body['imageIds'].filter((x): x is string => typeof x === 'string');
    const product = await adminProductImageService.reorderImages(
      readParam(req.params['productId']),
      imageIds,
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, 'Product images reordered successfully', HTTP_STATUS.OK);
  },

  setPrimaryImage: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const product = await adminProductImageService.setPrimaryImage(
      readParam(req.params['productId']),
      readParam(req.params['imageId']),
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, 'Primary product image updated', HTTP_STATUS.OK);
  },

  updateImage: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const file = req.file;
    const product = await adminProductImageService.updateImageOrReplace(
      readParam(req.params['productId']),
      readParam(req.params['imageId']),
      {
        alt: typeof body['alt'] === 'string' ? body['alt'] : undefined,
        caption: typeof body['caption'] === 'string' ? body['caption'] : undefined,
      },
      file
        ? {
            originalName: file.originalname,
            mimeType: file.mimetype,
            buffer: file.buffer,
          }
        : null,
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, 'Product image updated successfully', HTTP_STATUS.OK);
  },

  deleteImage: async (req: Request, res: Response): Promise<void> => {
    const actor = requireSubject(req);
    const product = await adminProductImageService.deleteImage(
      readParam(req.params['productId']),
      readParam(req.params['imageId']),
      actor,
      req,
    );
    sendSuccessResponse(res, { product }, 'Product image removed successfully', HTTP_STATUS.OK);
  },
};
