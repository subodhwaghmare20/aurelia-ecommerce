import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { CATALOG_IMAGE_MAX_BYTES } from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminCategoryService } from '../services/admin-category.service';
import {
  parseAdminCategoryListQuery,
  parseCategoryDeleteQuery,
  parseCategoryReorderPayload,
  parseCategoryWritePayload,
} from '../validators/admin-catalog.validator';

const singleCatalogUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CATALOG_IMAGE_MAX_BYTES, files: 1 },
}).single('image');

export function handleCatalogMediaUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  singleCatalogUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          err.code === 'LIMIT_FILE_SIZE'
            ? `Catalog image must not exceed ${Math.round(CATALOG_IMAGE_MAX_BYTES / (1024 * 1024))} MB.`
            : `Image upload error: ${err.message}`,
        ),
      );
      return;
    }
    next(err);
  });
}

function resolveActor(req: Request): AuthorizedSubject {
  const subject = buildAuthorizedSubject(req);
  if (!subject) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  return subject;
}

export class AdminCategoryController {
  public readonly listCategories = async (req: Request, res: Response): Promise<void> => {
    const query = parseAdminCategoryListQuery(req.query);
    const data = await adminCategoryService.listCategories(query);
    sendSuccessResponse(res, data, 'Admin categories fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getCategoryById = async (req: Request, res: Response): Promise<void> => {
    const categoryId = String(req.params['categoryId'] ?? '');
    const category = await adminCategoryService.getCategoryById(categoryId);
    sendSuccessResponse(res, { category }, 'Admin category fetched successfully', HTTP_STATUS.OK);
  };

  public readonly createCategory = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const payload = parseCategoryWritePayload(req.body, true);
    const category = await adminCategoryService.createCategory(payload, actor, req);
    sendSuccessResponse(res, { category }, 'Category created successfully', HTTP_STATUS.CREATED);
  };

  public readonly updateCategory = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const categoryId = String(req.params['categoryId'] ?? '');
    const payload = parseCategoryWritePayload(req.body, false);
    const category = await adminCategoryService.updateCategory(categoryId, payload, actor, req);
    sendSuccessResponse(res, { category }, 'Category updated successfully', HTTP_STATUS.OK);
  };

  public readonly reorderCategories = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const items = parseCategoryReorderPayload(req.body);
    const result = await adminCategoryService.reorderCategories(items, actor, req);
    sendSuccessResponse(res, result, 'Categories reordered successfully', HTTP_STATUS.OK);
  };

  public readonly uploadMedia = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const categoryId = String(req.params['categoryId'] ?? '');
    const target = req.query['target'] === 'banner' ? 'banner' : 'image';
    const file = req.file;
    if (!file) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'An image file field named "image" is required.');
    }
    const rawBody = req.body as Record<string, unknown> | undefined;
    const alt = typeof rawBody?.['alt'] === 'string' ? rawBody['alt'] : undefined;
    const category = await adminCategoryService.uploadCategoryMedia(
      categoryId,
      target,
      {
        originalName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
      },
      alt,
      actor,
      req,
    );
    sendSuccessResponse(res, { category }, 'Category media updated successfully', HTTP_STATUS.OK);
  };

  public readonly deleteCategory = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const categoryId = String(req.params['categoryId'] ?? '');
    const options = parseCategoryDeleteQuery(req.query);
    const result = await adminCategoryService.deleteCategory(categoryId, options, actor, req);
    sendSuccessResponse(
      res,
      result,
      result.mode === 'archive'
        ? 'Category archived successfully'
        : 'Category deleted successfully',
      HTTP_STATUS.OK,
    );
  };
}

export const adminCategoryController = new AdminCategoryController();
