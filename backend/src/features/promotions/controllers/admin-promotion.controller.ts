import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { CATALOG_IMAGE_MAX_BYTES } from '../../../storage/image-upload.util';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { adminPromotionService } from '../services/admin-promotion.service';
import {
  parseCouponListQuery,
  parseCreateCouponBody,
  parseCreatePromotionBody,
  parseObjectIdParam,
  parseStatusUpdateBody,
  parseUpdateCouponBody,
  parseUpdatePromotionBody,
} from '../validators/promotion.validator';

const singlePromoBannerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CATALOG_IMAGE_MAX_BYTES, files: 1 },
}).single('image');

export function handlePromotionBannerUpload(req: Request, res: Response, next: NextFunction): void {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }

  singlePromoBannerUpload(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      next(
        new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          err.code === 'LIMIT_FILE_SIZE'
            ? `Banner image must not exceed ${Math.round(CATALOG_IMAGE_MAX_BYTES / (1024 * 1024))} MB.`
            : `Banner upload error: ${err.message}`,
        ),
      );
      return;
    }
    next(err);
  });
}

export class AdminPromotionController {
  // Coupons
  public listCoupons = async (req: Request, res: Response): Promise<void> => {
    const query = parseCouponListQuery(req.query);
    const data = await adminPromotionService.listCoupons(query);
    sendSuccessResponse(res, data, 'Admin coupons retrieved successfully');
  };

  public getCouponById = async (req: Request, res: Response): Promise<void> => {
    const couponId = parseObjectIdParam(req.params['id'], 'coupon');
    const coupon = await adminPromotionService.getCouponById(couponId);
    sendSuccessResponse(res, { coupon }, 'Coupon details retrieved successfully');
  };

  public createCoupon = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const input = parseCreateCouponBody(req.body);
    const result = await adminPromotionService.createCoupon(actorId, input);
    sendSuccessResponse(res, result, 'Coupon created successfully', HTTP_STATUS.CREATED);
  };

  public updateCoupon = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const couponId = parseObjectIdParam(req.params['id'], 'coupon');
    const input = parseUpdateCouponBody(req.body);
    const coupon = await adminPromotionService.updateCoupon(actorId, couponId, input);
    sendSuccessResponse(res, { coupon }, 'Coupon updated successfully');
  };

  public updateCouponStatus = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const couponId = parseObjectIdParam(req.params['id'], 'coupon');
    const { status } = parseStatusUpdateBody(req.body);
    const coupon = await adminPromotionService.updateCouponStatus(actorId, couponId, status);
    sendSuccessResponse(res, { coupon }, `Coupon status updated to "${status}"`);
  };

  public archiveCoupon = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const couponId = parseObjectIdParam(req.params['id'], 'coupon');
    const coupon = await adminPromotionService.updateCouponStatus(actorId, couponId, 'archived');
    sendSuccessResponse(res, { coupon }, 'Coupon archived successfully');
  };

  public listCouponRedemptions = async (req: Request, res: Response): Promise<void> => {
    const couponId = parseObjectIdParam(req.params['id'], 'coupon');
    const page = Math.max(1, Number(req.query['page'] ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query['limit'] ?? 20) || 20));
    const data = await adminPromotionService.listCouponRedemptions(couponId, page, limit);
    sendSuccessResponse(res, data, 'Coupon redemptions retrieved successfully');
  };

  // Campaigns
  public listCampaigns = async (req: Request, res: Response): Promise<void> => {
    const query = parseCouponListQuery(req.query);
    const data = await adminPromotionService.listCampaigns(query);
    sendSuccessResponse(res, data, 'Promotional campaigns retrieved successfully');
  };

  public getCampaignById = async (req: Request, res: Response): Promise<void> => {
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    const promotion = await adminPromotionService.getCampaignById(id);
    sendSuccessResponse(res, { promotion }, 'Promotional campaign retrieved successfully');
  };

  public createCampaign = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const input = parseCreatePromotionBody(req.body);
    const promotion = await adminPromotionService.createCampaign(actorId, input);
    sendSuccessResponse(
      res,
      { promotion },
      'Promotional campaign created successfully',
      HTTP_STATUS.CREATED,
    );
  };

  public updateCampaign = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    const input = parseUpdatePromotionBody(req.body);
    const promotion = await adminPromotionService.updateCampaign(actorId, id, input);
    sendSuccessResponse(res, { promotion }, 'Promotional campaign updated successfully');
  };

  public updateCampaignStatus = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    const { status } = parseStatusUpdateBody(req.body);
    const promotion = await adminPromotionService.updateCampaignStatus(actorId, id, status);
    sendSuccessResponse(res, { promotion }, `Campaign status updated to "${status}"`);
  };

  public archiveCampaign = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    const promotion = await adminPromotionService.updateCampaignStatus(actorId, id, 'archived');
    sendSuccessResponse(res, { promotion }, 'Promotional campaign archived successfully');
  };

  public uploadBanner = async (req: Request, res: Response): Promise<void> => {
    const actorId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    if (!req.file) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Banner image file is required.');
    }
    const bodyRecord = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const altText = typeof bodyRecord['alt'] === 'string' ? bodyRecord['alt'] : undefined;
    const promotion = await adminPromotionService.uploadCampaignBanner(
      actorId,
      id,
      req.file,
      altText,
    );
    sendSuccessResponse(res, { promotion }, 'Campaign banner uploaded successfully');
  };

  public getPromotionAnalytics = async (_req: Request, res: Response): Promise<void> => {
    const analytics = await adminPromotionService.getPromotionAnalytics();
    sendSuccessResponse(res, analytics, 'Promotion analytics retrieved successfully');
  };
}

export const adminPromotionController = new AdminPromotionController();
