import mongoose from 'mongoose';
import type { UserRole } from '../../../authorization/constants/roles';
import { HTTP_STATUS, type HttpStatusCode } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import {
  paiseToRupees,
  resolveEffectiveTaxBps,
  rupeesToPaise,
} from '../../cart/config/cart-rules.config';
import type { ICartDocument } from '../../cart/models/cart.model';
import type { LeanCartProductRecord } from '../../cart/repositories/cart.repository';
import { CartValidationService } from '../../cart/services/cart-validation.service';
import { OrderModel } from '../../orders/models/order.model';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { CouponRedemptionModel } from '../models/coupon-redemption.model';
import {
  CouponModel,
  normalizeCouponCode,
  resolveEffectiveCouponStatus,
  type ICouponDocument,
} from '../models/coupon.model';
import {
  formatCampaignDiscountLabel,
  mapCampaignToPublicOfferDto,
  PromotionCampaignModel,
  resolveEffectiveCampaignStatus,
  type IPromotionCampaignDocument,
} from '../models/promotion-campaign.model';
import type {
  AppliedCampaignSnapshotDto,
  AppliedCouponSnapshotDto,
  ItemDiscountAllocationDto,
  PromotionPricingBreakdownDto,
  PublicPromotionOfferDto,
} from '../types/promotion.types';

export interface CustomerEligibilityContext {
  readonly userId: string | null;
  readonly userRoles: readonly UserRole[];
  readonly accountCreatedAt: Date | null;
  readonly priorOrderCount: number | null;
}

export interface EvaluableCartLine {
  readonly itemId: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly brandId: string;
  readonly categorySlug: string;
  readonly variantId: string | null;
  readonly quantity: number;
  readonly unitSellingPricePaise: number;
  readonly unitOriginalPricePaise: number;
  readonly lineSubtotalPaise: number;
  readonly lineOriginalSubtotalPaise: number;
  readonly catalogProductDiscountPaise: number;
  readonly taxRateBps: number;
  readonly taxInclusive: boolean;
}

interface InternalRuleScope {
  readonly applicableProducts: readonly { toString(): string }[];
  readonly applicableCategories: readonly { toString(): string }[];
  readonly applicableBrands: readonly { toString(): string }[];
  readonly excludedProducts: readonly { toString(): string }[];
  readonly excludedCategories: readonly { toString(): string }[];
  readonly excludedBrands: readonly { toString(): string }[];
}

export interface ProductApplicableOfferSummary {
  readonly id: string;
  readonly source: 'campaign' | 'coupon';
  readonly title: string;
  readonly description: string;
  readonly badgeText: string;
  readonly promotionType: string;
  readonly discountMode: string;
  readonly couponCode: string | null;
}

function extractObjectIdStr(ref: unknown): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  if (ref instanceof mongoose.Types.ObjectId) return ref.toHexString();
  if (typeof ref === 'object' && '_id' in ref) {
    const nested = ref._id;
    return nested instanceof mongoose.Types.ObjectId
      ? nested.toHexString()
      : typeof nested === 'string'
        ? nested
        : '';
  }
  return '';
}

export class PromotionEngineService {
  private readonly cartValidation = new CartValidationService();

  public async buildCustomerEligibilityContext(
    userId: string | null,
  ): Promise<CustomerEligibilityContext> {
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return {
        userId: null,
        userRoles: [],
        accountCreatedAt: null,
        priorOrderCount: null,
      };
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const [userDoc, priorOrdersCount] = await Promise.all([
      UserModel.findById(userObjId, 'roles role createdAt').lean().exec(),
      OrderModel.countDocuments({
        user: userObjId,
        fulfillmentStatus: { $ne: 'cancelled' },
      }).exec(),
    ]);

    const roles: UserRole[] =
      userDoc && Array.isArray(userDoc.roles) && userDoc.roles.length > 0
        ? userDoc.roles
        : userDoc?.role
          ? [userDoc.role]
          : ['customer'];

    return {
      userId,
      userRoles: roles,
      accountCreatedAt: userDoc?.createdAt ?? null,
      priorOrderCount: priorOrdersCount,
    };
  }

  public extractEvaluableLinesFromCart(
    cart: ICartDocument | null,
    productsById: Map<string, LeanCartProductRecord>,
  ): readonly EvaluableCartLine[] {
    if (!cart || cart.items.length === 0) {
      return [];
    }

    const lines: EvaluableCartLine[] = [];
    for (const subdoc of cart.items) {
      const productId = subdoc.product.toString();
      const product = productsById.get(productId);
      if (!product) continue;

      const resolved = this.cartValidation.resolveProductState(product, subdoc.variantId);
      if (!resolved.isPublishedAndActive || resolved.availableStock <= 0) {
        continue;
      }

      const qty = Math.min(subdoc.quantity, resolved.maxAllowedQuantity);
      if (qty <= 0) continue;

      const lineSubtotalPaise = resolved.unitSellingPricePaise * qty;
      const lineOriginalSubtotalPaise = resolved.unitOriginalPricePaise * qty;
      const catalogProductDiscountPaise = Math.max(
        0,
        lineOriginalSubtotalPaise - lineSubtotalPaise,
      );

      lines.push({
        itemId: subdoc._id.toString(),
        productId,
        categoryId: extractObjectIdStr(product.category),
        brandId: extractObjectIdStr(product.brand),
        categorySlug: resolved.categorySlug,
        variantId: subdoc.variantId ?? null,
        quantity: qty,
        unitSellingPricePaise: resolved.unitSellingPricePaise,
        unitOriginalPricePaise: resolved.unitOriginalPricePaise,
        lineSubtotalPaise,
        lineOriginalSubtotalPaise,
        catalogProductDiscountPaise,
        taxRateBps: resolveEffectiveTaxBps(product.pricing.taxPercentage, resolved.categorySlug),
        taxInclusive: product.pricing.taxInclusive !== false,
      });
    }

    return lines;
  }

  public isLineEligibleForRule(line: EvaluableCartLine, rule: InternalRuleScope): boolean {
    const excludedProd = new Set(rule.excludedProducts.map((id) => id.toString()));
    const excludedCat = new Set(rule.excludedCategories.map((id) => id.toString()));
    const excludedBrand = new Set(rule.excludedBrands.map((id) => id.toString()));

    if (
      excludedProd.has(line.productId) ||
      (line.categoryId && excludedCat.has(line.categoryId)) ||
      (line.brandId && excludedBrand.has(line.brandId))
    ) {
      return false;
    }

    const incProd = new Set(rule.applicableProducts.map((id) => id.toString()));
    const incCat = new Set(rule.applicableCategories.map((id) => id.toString()));
    const incBrand = new Set(rule.applicableBrands.map((id) => id.toString()));

    if (incProd.size === 0 && incCat.size === 0 && incBrand.size === 0) {
      return true;
    }

    return (
      incProd.has(line.productId) ||
      (Boolean(line.categoryId) && incCat.has(line.categoryId)) ||
      (Boolean(line.brandId) && incBrand.has(line.brandId))
    );
  }

  public async evaluatePricingWithPromotions(input: {
    readonly lines: readonly EvaluableCartLine[];
    readonly couponCodes: readonly string[];
    readonly baseShippingChargePaise: number;
    readonly customerCtx: CustomerEligibilityContext;
    readonly strictCouponValidation?: boolean;
    readonly excludeCheckoutSessionIdFromUsage?: string;
    readonly now?: Date;
  }): Promise<PromotionPricingBreakdownDto> {
    const now = input.now ?? new Date();
    const lines = input.lines;

    if (lines.length === 0) {
      return this.emptyBreakdown(input.baseShippingChargePaise);
    }

    const normalizedCodes = Array.from(
      new Set(input.couponCodes.map((c) => normalizeCouponCode(c)).filter(Boolean)),
    );

    // Fetch active automatic campaigns sorted deterministically by priority DESC, createdAt ASC
    const activeCampaigns = await PromotionCampaignModel.find({
      status: 'active',
      startsAt: { $lte: now },
      expiresAt: { $gte: now },
    })
      .sort({ priority: -1, createdAt: 1 })
      .exec();

    // Initialize mutable per-line accumulators in integer paise
    const autoDiscountByLine = new Map<string, number>();
    const couponDiscountByLine = new Map<string, number>();
    const campaignsByLine = new Map<string, Set<string>>();
    const couponsByLine = new Map<string, Set<string>>();
    for (const l of lines) {
      autoDiscountByLine.set(l.itemId, 0);
      couponDiscountByLine.set(l.itemId, 0);
      campaignsByLine.set(l.itemId, new Set());
      couponsByLine.set(l.itemId, new Set());
    }

    const originalItemSubtotalPaise = lines.reduce(
      (acc, l) => acc + l.lineOriginalSubtotalPaise,
      0,
    );
    const catalogProductDiscountPaise = lines.reduce(
      (acc, l) => acc + l.catalogProductDiscountPaise,
      0,
    );
    const netMerchandiseBeforePromotionsPaise = lines.reduce(
      (acc, l) => acc + l.lineSubtotalPaise,
      0,
    );

    const remainingForLine = (line: EvaluableCartLine): number =>
      Math.max(
        0,
        line.lineSubtotalPaise -
          (autoDiscountByLine.get(line.itemId) ?? 0) -
          (couponDiscountByLine.get(line.itemId) ?? 0),
      );

    const appliedCampaigns: AppliedCampaignSnapshotDto[] = [];
    const seenCampaignIds = new Set<string>();
    let automaticPromotionDiscountPaise = 0;
    let productLevelPromotionDiscountPaise = 0;
    let cartLevelDiscountPaise = 0;
    let campaignShippingDiscountPaise = 0;
    let stopAutoMerchandiseStacking = false;

    // Step 1: Evaluate automatic promotional campaigns in priority order
    for (const campaign of activeCampaigns) {
      const cId = campaign._id.toString();
      if (seenCampaignIds.has(cId)) continue;
      if (resolveEffectiveCampaignStatus(campaign) !== 'active') continue;
      if (
        campaign.totalUsageLimit !== null &&
        campaign.currentUsageCount >= campaign.totalUsageLimit
      ) {
        continue;
      }
      if (!(await this.checkCampaignCustomerEligibility(campaign, input.customerCtx))) {
        continue;
      }

      const eligibleLines = lines.filter((l) => this.isLineEligibleForRule(l, campaign));
      if (eligibleLines.length === 0) continue;

      const eligibleTotalQty = eligibleLines.reduce((sum, l) => sum + l.quantity, 0);
      const eligibleRemainingPaise = eligibleLines.reduce((sum, l) => sum + remainingForLine(l), 0);

      if (eligibleRemainingPaise < campaign.minPurchasePaise) continue;
      if (eligibleTotalQty < campaign.minQuantity) continue;

      if (campaign.discountMode === 'free_shipping') {
        const remainingShip = Math.max(
          0,
          input.baseShippingChargePaise - campaignShippingDiscountPaise,
        );
        if (remainingShip <= 0) continue;
        campaignShippingDiscountPaise += remainingShip;
        seenCampaignIds.add(cId);
        appliedCampaigns.push({
          campaignId: cId,
          name: campaign.name,
          promotionType: campaign.promotionType,
          discountMode: campaign.discountMode,
          priority: campaign.priority,
          badgeText: campaign.displayConfig?.badgeText ?? null,
          discountAmountPaise: 0,
          discountAmount: 0,
          shippingDiscountPaise: remainingShip,
          shippingDiscount: paiseToRupees(remainingShip),
          freeQuantityAwarded: 0,
        });
        continue;
      }

      if (stopAutoMerchandiseStacking) continue;

      if (campaign.discountMode === 'buy_x_get_y') {
        const bxgy = this.calculateBuyXGetYDiscount(
          eligibleLines,
          remainingForLine,
          campaign.buyQuantity ?? 1,
          campaign.getQuantity ?? 1,
          campaign.getDiscountPercent ?? 100,
          campaign.maxFreeQuantity,
          campaign.maxDiscountPaise,
        );

        if (bxgy.discountPaise <= 0) continue;

        for (const [itemId, amt] of bxgy.perLineDiscountPaise.entries()) {
          if (amt > 0) {
            autoDiscountByLine.set(itemId, (autoDiscountByLine.get(itemId) ?? 0) + amt);
            campaignsByLine.get(itemId)?.add(cId);
          }
        }
        automaticPromotionDiscountPaise += bxgy.discountPaise;
        productLevelPromotionDiscountPaise += bxgy.discountPaise;
        seenCampaignIds.add(cId);
        appliedCampaigns.push({
          campaignId: cId,
          name: campaign.name,
          promotionType: campaign.promotionType,
          discountMode: campaign.discountMode,
          priority: campaign.priority,
          badgeText: campaign.displayConfig?.badgeText ?? null,
          discountAmountPaise: bxgy.discountPaise,
          discountAmount: paiseToRupees(bxgy.discountPaise),
          shippingDiscountPaise: 0,
          shippingDiscount: 0,
          freeQuantityAwarded: bxgy.freeQuantityAwarded,
        });

        if (!campaign.stackable) {
          stopAutoMerchandiseStacking = true;
        }
        continue;
      }

      // percentage or fixed_amount automatic discount
      let rawDiscount: number;
      if (campaign.discountMode === 'percentage') {
        rawDiscount = Math.round((eligibleRemainingPaise * campaign.discountValue) / 100);
        if (campaign.maxDiscountPaise !== null) {
          rawDiscount = Math.min(rawDiscount, campaign.maxDiscountPaise);
        }
      } else {
        rawDiscount = campaign.discountValue;
      }

      const appliedDiscount = Math.min(rawDiscount, eligibleRemainingPaise);
      if (appliedDiscount <= 0) continue;

      const alloc = this.allocateAmountAcrossLines(
        eligibleLines,
        appliedDiscount,
        remainingForLine,
      );
      for (const [itemId, amt] of alloc.entries()) {
        if (amt > 0) {
          autoDiscountByLine.set(itemId, (autoDiscountByLine.get(itemId) ?? 0) + amt);
          campaignsByLine.get(itemId)?.add(cId);
        }
      }

      automaticPromotionDiscountPaise += appliedDiscount;
      if (campaign.promotionType === 'cart_discount') {
        cartLevelDiscountPaise += appliedDiscount;
      } else {
        productLevelPromotionDiscountPaise += appliedDiscount;
      }

      seenCampaignIds.add(cId);
      appliedCampaigns.push({
        campaignId: cId,
        name: campaign.name,
        promotionType: campaign.promotionType,
        discountMode: campaign.discountMode,
        priority: campaign.priority,
        badgeText: campaign.displayConfig?.badgeText ?? null,
        discountAmountPaise: appliedDiscount,
        discountAmount: paiseToRupees(appliedDiscount),
        shippingDiscountPaise: 0,
        shippingDiscount: 0,
        freeQuantityAwarded: 0,
      });

      if (!campaign.stackable) {
        stopAutoMerchandiseStacking = true;
      }
    }

    // Step 2: Evaluate requested coupon codes
    const appliedCoupons: AppliedCouponSnapshotDto[] = [];
    const warnings: string[] = [];
    let couponDiscountPaise = 0;
    let couponShippingDiscountPaise = 0;

    if (normalizedCodes.length > 0) {
      const couponDocs = await CouponModel.find({ code: { $in: normalizedCodes } }).exec();
      const couponByCode = new Map<string, ICouponDocument>(couponDocs.map((c) => [c.code, c]));

      // Sort normalizedCodes consistently by coupon priority DESC so higher priority evaluates first
      const sortedCodes = [...normalizedCodes].sort((a, b) => {
        const ca = couponByCode.get(a);
        const cb = couponByCode.get(b);
        return (cb?.priority ?? 0) - (ca?.priority ?? 0);
      });

      for (const code of sortedCodes) {
        const coupon = couponByCode.get(code) ?? null;
        const fail = (
          message: string,
          status: HttpStatusCode = HTTP_STATUS.BAD_REQUEST,
        ): never | null => {
          if (input.strictCouponValidation) {
            throw new ApiError(status, message, [{ field: 'code', message }]);
          }
          warnings.push(`Coupon "${code}": ${message}`);
          return null;
        };

        if (!coupon) {
          fail('Invalid coupon code.', HTTP_STATUS.NOT_FOUND);
          continue;
        }

        const effectiveStatus = resolveEffectiveCouponStatus(coupon);
        if (effectiveStatus === 'expired' || coupon.expiresAt.getTime() <= now.getTime()) {
          fail('Coupon has expired.');
          continue;
        }
        if (coupon.status !== 'active' || coupon.startsAt.getTime() > now.getTime()) {
          fail('Invalid or inactive coupon code.');
          continue;
        }

        if (coupon.totalUsageLimit !== null) {
          let effectiveTotalUsed = coupon.currentUsageCount;
          if (
            input.excludeCheckoutSessionIdFromUsage &&
            mongoose.isValidObjectId(input.excludeCheckoutSessionIdFromUsage)
          ) {
            const ownPending = await CouponRedemptionModel.exists({
              coupon: coupon._id,
              checkoutSession: new mongoose.Types.ObjectId(input.excludeCheckoutSessionIdFromUsage),
              status: 'pending',
            }).exec();
            if (ownPending) {
              effectiveTotalUsed = Math.max(0, effectiveTotalUsed - 1);
            }
          }
          if (effectiveTotalUsed >= coupon.totalUsageLimit) {
            fail('Coupon usage limit has been reached.');
            continue;
          }
        }

        // Check stacking compatibility against already applied coupons & automatic campaigns
        if (appliedCoupons.length > 0) {
          const allExistingStackable = appliedCoupons.every((c) => c.isStackable);
          if (!coupon.isStackable || !allExistingStackable) {
            fail('This coupon cannot be combined with another applied coupon.');
            continue;
          }
        }
        if (
          !coupon.stackWithAutoCampaigns &&
          appliedCampaigns.some((c) => c.discountAmountPaise > 0)
        ) {
          fail('This coupon cannot be combined with automatic promotional offers already active.');
          continue;
        }

        const customerCheckError = await this.validateCouponCustomerEligibility(
          coupon,
          input.customerCtx,
          input.excludeCheckoutSessionIdFromUsage,
        );
        if (customerCheckError) {
          fail(customerCheckError);
          continue;
        }

        const eligibleLines = lines.filter((l) => this.isLineEligibleForRule(l, coupon));
        if (eligibleLines.length === 0) {
          fail('Coupon is not applicable to these products.');
          continue;
        }

        const eligibleUnits = eligibleLines.reduce((sum, l) => sum + l.quantity, 0);
        if (eligibleUnits < coupon.minItemCount) {
          fail(`Add at least ${coupon.minItemCount} eligible item(s) to use this coupon.`);
          continue;
        }

        const eligibleRemainingPaise = eligibleLines.reduce(
          (sum, l) => sum + remainingForLine(l),
          0,
        );
        const totalRemainingCartPaise = lines.reduce((sum, l) => sum + remainingForLine(l), 0);

        // Minimum cart amount validates against eligible subtotal (or whole cart when global)
        const minCheckBase =
          coupon.applicableProducts.length === 0 &&
          coupon.applicableCategories.length === 0 &&
          coupon.applicableBrands.length === 0 &&
          coupon.excludedProducts.length === 0 &&
          coupon.excludedCategories.length === 0 &&
          coupon.excludedBrands.length === 0
            ? totalRemainingCartPaise
            : eligibleRemainingPaise;

        if (minCheckBase < coupon.minCartAmountPaise) {
          fail(
            `Minimum purchase amount of ₹${paiseToRupees(coupon.minCartAmountPaise)} not reached.`,
          );
          continue;
        }

        if (coupon.discountType === 'free_shipping') {
          const remainingShip = Math.max(
            0,
            input.baseShippingChargePaise -
              campaignShippingDiscountPaise -
              couponShippingDiscountPaise,
          );
          couponShippingDiscountPaise += remainingShip;
          appliedCoupons.push({
            couponId: coupon._id.toString(),
            code: coupon.code,
            name: coupon.name,
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
            maxDiscountPaise: coupon.maxDiscountPaise,
            discountAmountPaise: 0,
            discountAmount: 0,
            shippingDiscountPaise: remainingShip,
            shippingDiscount: paiseToRupees(remainingShip),
            isStackable: coupon.isStackable,
          });
          continue;
        }

        if (eligibleRemainingPaise <= 0) {
          fail('No eligible remaining amount to discount.');
          continue;
        }

        let rawCouponDiscount: number;
        if (coupon.discountType === 'percentage') {
          rawCouponDiscount = Math.round((eligibleRemainingPaise * coupon.discountValue) / 100);
          if (coupon.maxDiscountPaise !== null) {
            rawCouponDiscount = Math.min(rawCouponDiscount, coupon.maxDiscountPaise);
          }
        } else {
          rawCouponDiscount = coupon.discountValue;
        }

        const appliedAmt = Math.min(rawCouponDiscount, eligibleRemainingPaise);
        if (appliedAmt <= 0) {
          fail('Coupon produces zero discount for current items.');
          continue;
        }

        const alloc = this.allocateAmountAcrossLines(eligibleLines, appliedAmt, remainingForLine);
        for (const [itemId, amt] of alloc.entries()) {
          if (amt > 0) {
            couponDiscountByLine.set(itemId, (couponDiscountByLine.get(itemId) ?? 0) + amt);
            couponsByLine.get(itemId)?.add(coupon.code);
          }
        }

        couponDiscountPaise += appliedAmt;
        appliedCoupons.push({
          couponId: coupon._id.toString(),
          code: coupon.code,
          name: coupon.name,
          discountType: coupon.discountType,
          discountValue:
            coupon.discountType === 'fixed_amount'
              ? paiseToRupees(coupon.discountValue)
              : coupon.discountValue,
          maxDiscountPaise: coupon.maxDiscountPaise,
          discountAmountPaise: appliedAmt,
          discountAmount: paiseToRupees(appliedAmt),
          shippingDiscountPaise: 0,
          shippingDiscount: 0,
          isStackable: coupon.isStackable,
        });
      }
    }

    // Step 3: Recompute post-promotion taxes and per-item allocations deterministically
    let taxableAmountPaise = 0;
    let taxIncludedInPricesPaise = 0;
    let exclusiveTaxPaise = 0;
    const itemAllocations: ItemDiscountAllocationDto[] = [];

    for (const line of lines) {
      const autoDisc = autoDiscountByLine.get(line.itemId) ?? 0;
      const coupDisc = couponDiscountByLine.get(line.itemId) ?? 0;
      const totalPromoDisc = autoDisc + coupDisc;
      const finalMerchandisePaise = Math.max(0, line.lineSubtotalPaise - totalPromoDisc);

      let lineTaxPaise: number;
      if (line.taxInclusive) {
        const lineTaxableBasePaise =
          line.taxRateBps > 0
            ? Math.round((finalMerchandisePaise * 10_000) / (10_000 + line.taxRateBps))
            : finalMerchandisePaise;
        lineTaxPaise = Math.max(0, finalMerchandisePaise - lineTaxableBasePaise);
        taxableAmountPaise += lineTaxableBasePaise;
        taxIncludedInPricesPaise += lineTaxPaise;
      } else {
        lineTaxPaise = Math.round((finalMerchandisePaise * line.taxRateBps) / 10_000);
        taxableAmountPaise += finalMerchandisePaise;
        exclusiveTaxPaise += lineTaxPaise;
      }

      itemAllocations.push({
        itemId: line.itemId,
        productId: line.productId,
        variantId: line.variantId,
        originalMerchandisePaise: line.lineSubtotalPaise,
        catalogProductDiscountPaise: line.catalogProductDiscountPaise,
        automaticDiscountPaise: autoDisc,
        couponDiscountPaise: coupDisc,
        totalPromotionDiscountPaise: totalPromoDisc,
        finalMerchandisePaise,
        effectiveTaxPaise: lineTaxPaise,
        appliedCampaignIds: Array.from(campaignsByLine.get(line.itemId) ?? []),
        appliedCouponCodes: Array.from(couponsByLine.get(line.itemId) ?? []),
      });
    }

    const totalPromotionDiscountPaise = automaticPromotionDiscountPaise + couponDiscountPaise;
    const netMerchandiseAfterPromotionsPaise = Math.max(
      0,
      netMerchandiseBeforePromotionsPaise - totalPromotionDiscountPaise,
    );
    const totalShippingDiscountPaise = Math.min(
      input.baseShippingChargePaise,
      campaignShippingDiscountPaise + couponShippingDiscountPaise,
    );
    const effectiveShippingChargePaise = Math.max(
      0,
      input.baseShippingChargePaise - totalShippingDiscountPaise,
    );
    const totalTaxPaise = taxIncludedInPricesPaise + exclusiveTaxPaise;
    const finalPayablePaise = Math.max(
      0,
      netMerchandiseAfterPromotionsPaise + exclusiveTaxPaise + effectiveShippingChargePaise,
    );

    return {
      currency: 'INR',
      originalItemSubtotalPaise,
      catalogProductDiscountPaise,
      netMerchandiseBeforePromotionsPaise,
      productLevelPromotionDiscountPaise,
      automaticPromotionDiscountPaise,
      cartLevelDiscountPaise,
      couponDiscountPaise,
      totalPromotionDiscountPaise,
      netMerchandiseAfterPromotionsPaise,
      originalShippingChargePaise: input.baseShippingChargePaise,
      shippingDiscountPaise: totalShippingDiscountPaise,
      effectiveShippingChargePaise,
      taxableAmountPaise,
      taxIncludedInPricesPaise,
      exclusiveTaxPaise,
      totalTaxPaise,
      finalPayablePaise,
      appliedCoupons,
      appliedCampaigns,
      itemAllocations,
      warnings,
    };
  }

  public async listPublicActiveCampaigns(
    highlightOnly = false,
  ): Promise<readonly PublicPromotionOfferDto[]> {
    return publicCatalogCache.getOrCompute(
      `promotions:public:${highlightOnly ? 'highlight' : 'all'}`,
      async () => {
        const now = new Date();
        const filter: Record<string, unknown> = {
          status: 'active',
          startsAt: { $lte: now },
          expiresAt: { $gte: now },
        };
        if (highlightOnly) {
          filter['displayConfig.highlightOnHomepage'] = true;
        }

        const docs = await PromotionCampaignModel.find(filter)
          .sort({ priority: -1, createdAt: 1 })
          .limit(25)
          .exec();

        return docs
          .filter((d) => d.totalUsageLimit === null || d.currentUsageCount < d.totalUsageLimit)
          .map(mapCampaignToPublicOfferDto);
      },
    );
  }

  public async resolveEligibleOffersForProduct(product: {
    readonly id: string;
    readonly categoryId: string;
    readonly brandId: string;
    readonly categorySlug?: string;
    readonly pricePaise: number;
  }): Promise<readonly ProductApplicableOfferSummary[]> {
    const now = new Date();
    const line: EvaluableCartLine = {
      itemId: product.id,
      productId: product.id,
      categoryId: product.categoryId,
      brandId: product.brandId,
      categorySlug: product.categorySlug ?? '',
      variantId: null,
      quantity: 1,
      unitSellingPricePaise: product.pricePaise,
      unitOriginalPricePaise: product.pricePaise,
      lineSubtotalPaise: product.pricePaise,
      lineOriginalSubtotalPaise: product.pricePaise,
      catalogProductDiscountPaise: 0,
      taxRateBps: 0,
      taxInclusive: true,
    };

    const [campaigns, publicCoupons] = await Promise.all([
      PromotionCampaignModel.find({
        status: 'active',
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
        'displayConfig.showOnProductPage': true,
      })
        .sort({ priority: -1, createdAt: 1 })
        .limit(20)
        .exec(),
      CouponModel.find({
        status: 'active',
        isPubliclyListed: true,
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      })
        .sort({ priority: -1, createdAt: 1 })
        .limit(10)
        .exec(),
    ]);

    const offers: ProductApplicableOfferSummary[] = [];

    for (const campaign of campaigns) {
      if (
        campaign.totalUsageLimit !== null &&
        campaign.currentUsageCount >= campaign.totalUsageLimit
      ) {
        continue;
      }
      if (!this.isLineEligibleForRule(line, campaign)) continue;

      const label = formatCampaignDiscountLabel(campaign);
      offers.push({
        id: campaign._id.toString(),
        source: 'campaign',
        title: campaign.name,
        description: campaign.description || label,
        badgeText: campaign.displayConfig?.badgeText || label,
        promotionType: campaign.promotionType,
        discountMode: campaign.discountMode,
        couponCode: null,
      });
    }

    for (const coupon of publicCoupons) {
      if (coupon.totalUsageLimit !== null && coupon.currentUsageCount >= coupon.totalUsageLimit) {
        continue;
      }
      if (!this.isLineEligibleForRule(line, coupon)) continue;

      const label =
        coupon.discountType === 'free_shipping'
          ? `Use code ${coupon.code} for Free Shipping`
          : coupon.discountType === 'percentage'
            ? `Use code ${coupon.code} for ${coupon.discountValue}% off`
            : `Use code ${coupon.code} for ₹${paiseToRupees(coupon.discountValue)} off`;

      offers.push({
        id: coupon._id.toString(),
        source: 'coupon',
        title: label,
        description:
          coupon.minCartAmountPaise > 0
            ? `${coupon.description ? `${coupon.description} ` : ''}Min purchase ₹${paiseToRupees(coupon.minCartAmountPaise)}.`
            : coupon.description || coupon.name,
        badgeText: `Code: ${coupon.code}`,
        promotionType: 'coupon',
        discountMode: coupon.discountType,
        couponCode: coupon.code,
      });
    }

    return offers;
  }

  public async enrichPublicProductsWithOffers<
    T extends {
      readonly id: string;
      readonly brand: { readonly id: string };
      readonly category: { readonly id: string; readonly slug?: string };
      readonly pricing: { readonly sellingPrice: number };
    },
  >(
    products: readonly T[],
  ): Promise<
    ReadonlyArray<T & { readonly activeOffers?: readonly ProductApplicableOfferSummary[] }>
  > {
    if (products.length === 0) return [];
    const now = new Date();
    const [campaigns, publicCoupons] = await Promise.all([
      PromotionCampaignModel.find({
        status: 'active',
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
        'displayConfig.showOnProductPage': true,
      })
        .sort({ priority: -1, createdAt: 1 })
        .limit(20)
        .exec(),
      CouponModel.find({
        status: 'active',
        isPubliclyListed: true,
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      })
        .sort({ priority: -1, createdAt: 1 })
        .limit(10)
        .exec(),
    ]);

    return products.map((product) => {
      const line: EvaluableCartLine = {
        itemId: product.id,
        productId: product.id,
        categoryId: product.category.id,
        brandId: product.brand.id,
        categorySlug: product.category.slug ?? '',
        variantId: null,
        quantity: 1,
        unitSellingPricePaise: rupeesToPaise(product.pricing.sellingPrice),
        unitOriginalPricePaise: rupeesToPaise(product.pricing.sellingPrice),
        lineSubtotalPaise: rupeesToPaise(product.pricing.sellingPrice),
        lineOriginalSubtotalPaise: rupeesToPaise(product.pricing.sellingPrice),
        catalogProductDiscountPaise: 0,
        taxRateBps: 0,
        taxInclusive: true,
      };

      const matched: ProductApplicableOfferSummary[] = [];
      for (const campaign of campaigns) {
        if (
          campaign.totalUsageLimit !== null &&
          campaign.currentUsageCount >= campaign.totalUsageLimit
        ) {
          continue;
        }
        if (!this.isLineEligibleForRule(line, campaign)) continue;
        const label = formatCampaignDiscountLabel(campaign);
        matched.push({
          id: campaign._id.toString(),
          source: 'campaign',
          title: campaign.name,
          description: campaign.description || label,
          badgeText: campaign.displayConfig?.badgeText || label,
          promotionType: campaign.promotionType,
          discountMode: campaign.discountMode,
          couponCode: null,
        });
      }

      for (const coupon of publicCoupons) {
        if (coupon.totalUsageLimit !== null && coupon.currentUsageCount >= coupon.totalUsageLimit) {
          continue;
        }
        if (!this.isLineEligibleForRule(line, coupon)) continue;
        const label =
          coupon.discountType === 'free_shipping'
            ? `Code ${coupon.code}: Free Shipping`
            : coupon.discountType === 'percentage'
              ? `Code ${coupon.code}: ${coupon.discountValue}% off`
              : `Code ${coupon.code}: ₹${paiseToRupees(coupon.discountValue)} off`;
        matched.push({
          id: coupon._id.toString(),
          source: 'coupon',
          title: label,
          description: coupon.description || coupon.name,
          badgeText: `Code: ${coupon.code}`,
          promotionType: 'coupon',
          discountMode: coupon.discountType,
          couponCode: coupon.code,
        });
      }

      return { ...product, activeOffers: matched };
    });
  }

  private async checkCampaignCustomerEligibility(
    campaign: IPromotionCampaignDocument,
    ctx: CustomerEligibilityContext,
  ): Promise<boolean> {
    if (campaign.firstOrderOnly) {
      if (!ctx.userId || ctx.priorOrderCount === null || ctx.priorOrderCount > 0) {
        return false;
      }
    }
    if (campaign.newCustomerOnly) {
      if (!ctx.userId || !ctx.accountCreatedAt || ctx.priorOrderCount === null) {
        return false;
      }
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      if (ctx.priorOrderCount > 0 || ctx.accountCreatedAt.getTime() < thirtyDaysAgo) {
        return false;
      }
    }
    if (campaign.perCustomerUsageLimit !== null && ctx.userId) {
      const priorCampaignUses = await OrderModel.countDocuments({
        user: new mongoose.Types.ObjectId(ctx.userId),
        fulfillmentStatus: { $ne: 'cancelled' },
        'appliedCampaignSnapshots.campaignId': campaign._id.toString(),
      }).exec();
      if (priorCampaignUses >= campaign.perCustomerUsageLimit) {
        return false;
      }
    }
    return true;
  }

  private async validateCouponCustomerEligibility(
    coupon: ICouponDocument,
    ctx: CustomerEligibilityContext,
    excludeSessionId?: string,
  ): Promise<string | null> {
    const requiresUser =
      coupon.firstOrderOnly ||
      coupon.newCustomerOnly ||
      coupon.allowedCustomerIds.length > 0 ||
      coupon.allowedCustomerRoles.length > 0 ||
      coupon.perCustomerUsageLimit !== null;

    if (requiresUser && !ctx.userId) {
      return 'Please sign in to apply this coupon.';
    }

    if (coupon.allowedCustomerIds.length > 0 && ctx.userId) {
      const allowedSet = new Set(coupon.allowedCustomerIds.map((id) => id.toString()));
      if (!allowedSet.has(ctx.userId)) {
        return 'This coupon is available only to eligible customers.';
      }
    }

    if (coupon.allowedCustomerRoles.length > 0) {
      const allowedRoles = new Set(coupon.allowedCustomerRoles);
      if (!ctx.userRoles.some((r) => allowedRoles.has(r))) {
        return 'This coupon is available only to eligible customers.';
      }
    }

    if (coupon.firstOrderOnly && (ctx.priorOrderCount === null || ctx.priorOrderCount > 0)) {
      return 'This coupon is valid only on a customer first order.';
    }

    if (coupon.newCustomerOnly) {
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      if (
        !ctx.accountCreatedAt ||
        ctx.priorOrderCount === null ||
        ctx.priorOrderCount > 0 ||
        ctx.accountCreatedAt.getTime() < thirtyDaysAgo
      ) {
        return 'This coupon is available only to new customers.';
      }
    }

    if (coupon.perCustomerUsageLimit !== null && ctx.userId) {
      const query: Record<string, unknown> = {
        coupon: coupon._id,
        customer: new mongoose.Types.ObjectId(ctx.userId),
        status: { $in: ['pending', 'confirmed'] },
      };
      if (excludeSessionId && mongoose.isValidObjectId(excludeSessionId)) {
        query['checkoutSession'] = { $ne: new mongoose.Types.ObjectId(excludeSessionId) };
      }
      const userRedemptions = await CouponRedemptionModel.countDocuments(query).exec();
      if (userRedemptions >= coupon.perCustomerUsageLimit) {
        return 'You have already used this coupon.';
      }
    }

    return null;
  }

  private calculateBuyXGetYDiscount(
    eligibleLines: readonly EvaluableCartLine[],
    remainingForLine: (line: EvaluableCartLine) => number,
    buyQty: number,
    getQty: number,
    getDiscountPercent: number,
    maxFreeQuantity: number | null,
    maxDiscountPaise: number | null,
  ): {
    readonly discountPaise: number;
    readonly freeQuantityAwarded: number;
    readonly perLineDiscountPaise: Map<string, number>;
  } {
    const unitPool: Array<{ itemId: string; unitRemainingPaise: number }> = [];
    for (const line of eligibleLines) {
      const rem = remainingForLine(line);
      if (rem <= 0 || line.quantity <= 0) continue;
      // Distribute line remaining across its individual integer unit prices accurately
      const baseUnit = Math.floor(rem / line.quantity);
      const remainder = rem % line.quantity;
      for (let i = 0; i < line.quantity; i += 1) {
        unitPool.push({
          itemId: line.itemId,
          unitRemainingPaise: baseUnit + (i === line.quantity - 1 ? remainder : 0),
        });
      }
    }

    const groupSize = buyQty + getQty;
    if (groupSize <= 0 || unitPool.length < groupSize) {
      return { discountPaise: 0, freeQuantityAwarded: 0, perLineDiscountPaise: new Map() };
    }

    let freeUnits = Math.floor(unitPool.length / groupSize) * getQty;
    if (maxFreeQuantity !== null) {
      freeUnits = Math.min(freeUnits, maxFreeQuantity);
    }
    if (freeUnits <= 0) {
      return { discountPaise: 0, freeQuantityAwarded: 0, perLineDiscountPaise: new Map() };
    }

    // Award the discount on the cheapest eligible unit(s)
    unitPool.sort((a, b) => a.unitRemainingPaise - b.unitRemainingPaise);
    const chosenUnits = unitPool.slice(0, freeUnits);

    let totalDisc = 0;
    const perLine = new Map<string, number>();
    for (const unit of chosenUnits) {
      const unitDisc = Math.round((unit.unitRemainingPaise * getDiscountPercent) / 100);
      totalDisc += unitDisc;
      perLine.set(unit.itemId, (perLine.get(unit.itemId) ?? 0) + unitDisc);
    }

    if (maxDiscountPaise !== null && totalDisc > maxDiscountPaise) {
      totalDisc = maxDiscountPaise;
      const cappedAlloc = this.allocateAmountAcrossLines(
        eligibleLines,
        totalDisc,
        remainingForLine,
      );
      return {
        discountPaise: totalDisc,
        freeQuantityAwarded: freeUnits,
        perLineDiscountPaise: cappedAlloc,
      };
    }

    return {
      discountPaise: totalDisc,
      freeQuantityAwarded: freeUnits,
      perLineDiscountPaise: perLine,
    };
  }

  private allocateAmountAcrossLines(
    eligibleLines: readonly EvaluableCartLine[],
    totalDiscountPaise: number,
    remainingForLine: (line: EvaluableCartLine) => number,
  ): Map<string, number> {
    const map = new Map<string, number>();
    const pool = eligibleLines
      .map((l) => ({ itemId: l.itemId, available: remainingForLine(l) }))
      .filter((x) => x.available > 0);

    if (pool.length === 0 || totalDiscountPaise <= 0) return map;

    const poolSum = pool.reduce((sum, x) => sum + x.available, 0);
    if (poolSum <= 0) return map;

    const target = Math.min(totalDiscountPaise, poolSum);
    let allocatedSoFar = 0;

    for (let i = 0; i < pool.length; i += 1) {
      const entry = pool[i]!;
      let share: number;
      if (i === pool.length - 1) {
        share = Math.min(entry.available, target - allocatedSoFar);
      } else {
        share = Math.min(entry.available, Math.floor((target * entry.available) / poolSum));
      }
      allocatedSoFar += share;
      map.set(entry.itemId, share);
    }

    // Distribute any leftover remainder paise deterministically
    let leftover = target - allocatedSoFar;
    for (const entry of pool) {
      if (leftover <= 0) break;
      const current = map.get(entry.itemId) ?? 0;
      const room = entry.available - current;
      if (room > 0) {
        const extra = Math.min(room, leftover);
        map.set(entry.itemId, current + extra);
        leftover -= extra;
      }
    }

    return map;
  }

  public emptyBreakdown(baseShippingChargePaise = 0): PromotionPricingBreakdownDto {
    return {
      currency: 'INR',
      originalItemSubtotalPaise: 0,
      catalogProductDiscountPaise: 0,
      netMerchandiseBeforePromotionsPaise: 0,
      productLevelPromotionDiscountPaise: 0,
      automaticPromotionDiscountPaise: 0,
      cartLevelDiscountPaise: 0,
      couponDiscountPaise: 0,
      totalPromotionDiscountPaise: 0,
      netMerchandiseAfterPromotionsPaise: 0,
      originalShippingChargePaise: baseShippingChargePaise,
      shippingDiscountPaise: 0,
      effectiveShippingChargePaise: baseShippingChargePaise,
      taxableAmountPaise: 0,
      taxIncludedInPricesPaise: 0,
      exclusiveTaxPaise: 0,
      totalTaxPaise: 0,
      finalPayablePaise: baseShippingChargePaise,
      appliedCoupons: [],
      appliedCampaigns: [],
      itemAllocations: [],
      warnings: [],
    };
  }
}

export const promotionEngineService = new PromotionEngineService();
