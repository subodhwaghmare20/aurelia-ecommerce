import type { Request, Response } from 'express';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminBrandService } from '../services/admin-brand.service';
import {
  parseAdminBrandListQuery,
  parseBrandWritePayload,
} from '../validators/admin-catalog.validator';

function resolveActor(req: Request): AuthorizedSubject {
  const subject = buildAuthorizedSubject(req);
  if (!subject) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  return subject;
}

export class AdminBrandController {
  public readonly listBrands = async (req: Request, res: Response): Promise<void> => {
    const query = parseAdminBrandListQuery(req.query);
    const data = await adminBrandService.listBrands(query);
    sendSuccessResponse(res, data, 'Admin brands fetched successfully', HTTP_STATUS.OK);
  };

  public readonly getBrandById = async (req: Request, res: Response): Promise<void> => {
    const brandId = String(req.params['brandId'] ?? '');
    const brand = await adminBrandService.getBrandById(brandId);
    sendSuccessResponse(res, { brand }, 'Admin brand fetched successfully', HTTP_STATUS.OK);
  };

  public readonly createBrand = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const payload = parseBrandWritePayload(req.body, true);
    const brand = await adminBrandService.createBrand(payload, actor, req);
    sendSuccessResponse(res, { brand }, 'Brand created successfully', HTTP_STATUS.CREATED);
  };

  public readonly updateBrand = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const brandId = String(req.params['brandId'] ?? '');
    const payload = parseBrandWritePayload(req.body, false);
    const brand = await adminBrandService.updateBrand(brandId, payload, actor, req);
    sendSuccessResponse(res, { brand }, 'Brand updated successfully', HTTP_STATUS.OK);
  };

  public readonly uploadMedia = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const brandId = String(req.params['brandId'] ?? '');
    const target = req.query['target'] === 'banner' ? 'banner' : 'logo';
    const file = req.file;
    if (!file) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'An image file field named "image" is required.');
    }
    const rawBody = req.body as Record<string, unknown> | undefined;
    const alt = typeof rawBody?.['alt'] === 'string' ? rawBody['alt'] : undefined;
    const brand = await adminBrandService.uploadBrandMedia(
      brandId,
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
    sendSuccessResponse(res, { brand }, 'Brand media updated successfully', HTTP_STATUS.OK);
  };

  public readonly deleteBrand = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const brandId = String(req.params['brandId'] ?? '');
    const mode = req.query['mode'] === 'archive' ? 'archive' : 'delete';
    const result = await adminBrandService.deleteBrand(brandId, mode, actor, req);
    sendSuccessResponse(
      res,
      result,
      result.mode === 'archive' ? 'Brand archived successfully' : 'Brand deleted successfully',
      HTTP_STATUS.OK,
    );
  };
}

export const adminBrandController = new AdminBrandController();
