import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import type { CartRequest } from '../../cart/middlewares/cart-actor.middleware';
import { CartRepository } from '../../cart/repositories/cart.repository';
import { hashGuestCartToken } from '../../cart/utils/guest-cart-token.util';
import { CouponRedemptionModel } from '../models/coupon-redemption.model';
import { CouponModel, mapCouponToDto } from '../models/coupon.model';
import {
  mapCampaignToPublicOfferDto,
  PromotionCampaignModel,
} from '../models/promotion-campaign.model';
import { promotionEngineService } from '../services/promotion-engine.service';
import { parseCouponCodeBody, parseObjectIdParam } from '../validators/promotion.validator';

export class PromotionController {
  private readonly cartRepo = new CartRepository();

  public listActivePromotions = async (req: Request, res: Response): Promise<void> => {
    const highlightOnly = req.query['highlight'] === 'true';
    const promotions = await promotionEngineService.listPublicActiveCampaigns(highlightOnly);
    sendSuccessResponse(res, { promotions }, 'Active promotions fetched successfully');
  };

  public getPublicPromotionById = async (req: Request, res: Response): Promise<void> => {
    const id = parseObjectIdParam(req.params['id'], 'promotion');
    const now = new Date();
    const doc = await PromotionCampaignModel.findOne({
      _id: new mongoose.Types.ObjectId(id),
      status: 'active',
      startsAt: { $lte: now },
      expiresAt: { $gte: now },
    }).exec();

    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Promotional offer not found or no longer active.');
    }

    sendSuccessResponse(
      res,
      { promotion: mapCampaignToPublicOfferDto(doc) },
      'Promotion details retrieved successfully',
    );
  };

  public validateCouponCode = async (req: Request, res: Response): Promise<void> => {
    const { code } = parseCouponCodeBody(req.body);
    const actor = (req as CartRequest).cartActor ?? {
      userId: (req as AuthenticatedRequest).auth?.user.id ?? null,
      verifiedGuestToken: null,
    };

    const cart = actor.userId
      ? await this.cartRepo.findByUserId(actor.userId)
      : actor.verifiedGuestToken
        ? await this.cartRepo.findByGuestTokenHash(hashGuestCartToken(actor.verifiedGuestToken))
        : null;

    if (!cart || cart.items.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Add eligible items to your cart before validating a coupon code.',
      );
    }

    const productIds = cart.items.map((item) => item.product.toString());
    const [productsById, customerCtx] = await Promise.all([
      this.cartRepo.findProductsMapByIds(productIds),
      promotionEngineService.buildCustomerEligibilityContext(actor.userId),
    ]);
    const lines = promotionEngineService.extractEvaluableLinesFromCart(cart, productsById);

    if (lines.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Your cart contains no eligible purchasable items.',
      );
    }

    const candidateCodes = Array.from(
      new Set([...(cart.appliedCouponCodes ?? []), code].filter(Boolean)),
    );
    const netBeforePromo = lines.reduce((sum, l) => sum + l.lineSubtotalPaise, 0);
    const estimatedShippingPaise = netBeforePromo >= 99_900 ? 0 : 9_900;

    const breakdown = await promotionEngineService.evaluatePricingWithPromotions({
      lines,
      couponCodes: candidateCodes,
      baseShippingChargePaise: estimatedShippingPaise,
      customerCtx,
      strictCouponValidation: true,
    });

    const matched = breakdown.appliedCoupons.find((c) => c.code === code) ?? null;
    sendSuccessResponse(
      res,
      {
        valid: Boolean(matched),
        coupon: matched,
        breakdown,
      },
      `Coupon "${code}" is valid.`,
    );
  };

  public listMyCoupons = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const ctx = await promotionEngineService.buildCustomerEligibilityContext(userId);
    const now = new Date();

    const candidates = await CouponModel.find({
      status: 'active',
      startsAt: { $lte: now },
      expiresAt: { $gte: now },
      $or: [
        { allowedCustomerIds: new mongoose.Types.ObjectId(userId) },
        { isPubliclyListed: true, allowedCustomerIds: { $size: 0 } },
      ],
    })
      .sort({ priority: -1, expiresAt: 1 })
      .limit(30)
      .exec();

    const eligible: ReturnType<typeof mapCouponToDto>[] = [];
    for (const coupon of candidates) {
      if (coupon.totalUsageLimit !== null && coupon.currentUsageCount >= coupon.totalUsageLimit) {
        continue;
      }
      if (coupon.firstOrderOnly && (ctx.priorOrderCount ?? 0) > 0) continue;
      if (coupon.allowedCustomerRoles.length > 0) {
        if (!ctx.userRoles.some((r) => coupon.allowedCustomerRoles.includes(r))) continue;
      }
      if (coupon.perCustomerUsageLimit !== null) {
        const used = await CouponRedemptionModel.countDocuments({
          coupon: coupon._id,
          customer: new mongoose.Types.ObjectId(userId),
          status: { $in: ['pending', 'confirmed'] },
        }).exec();
        if (used >= coupon.perCustomerUsageLimit) continue;
      }

      const dto = mapCouponToDto(coupon);
      // Redact internal allowedCustomerIds from customer responses
      eligible.push({
        ...dto,
        allowedCustomerIds: [],
        allowedCustomerRoles: [],
      });
    }

    sendSuccessResponse(res, { coupons: eligible }, 'Eligible coupons fetched successfully');
  };
}

export const promotionController = new PromotionController();
