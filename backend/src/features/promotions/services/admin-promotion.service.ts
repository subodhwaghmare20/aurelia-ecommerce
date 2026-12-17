import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { validateCatalogImageBuffer } from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { publicCatalogCache } from '../../seo/services/public-catalog-cache.service';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import { OrderModel } from '../../orders/models/order.model';
import { CouponRedemptionModel, mapCouponRedemptionToDto } from '../models/coupon-redemption.model';
import {
  CouponModel,
  mapCouponToDto,
  normalizeCouponCode,
  type ICouponDocument,
} from '../models/coupon.model';
import {
  mapCampaignToDto,
  PromotionCampaignModel,
  type IPromotionCampaignDocument,
} from '../models/promotion-campaign.model';
import type {
  CampaignPerformanceDto,
  CouponDto,
  CouponRedemptionDto,
  CouponStatus,
  PromotionCampaignDto,
  PromotionCampaignStatus,
} from '../types/promotion.types';

function slugifyName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function generateSecureCode(prefix: string): string {
  const cleanPrefix = normalizeCouponCode(prefix || 'PROMO').replace(/[^A-Z0-9_-]/g, '') || 'PROMO';
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${cleanPrefix}-${suffix}`.slice(0, 40);
}

function toObjectIds(ids?: readonly string[]): mongoose.Types.ObjectId[] {
  return Array.from(new Set(ids ?? [])).map((id) => new mongoose.Types.ObjectId(id));
}

export class AdminPromotionService {
  public async listCoupons(query: {
    readonly search: string;
    readonly status: string;
    readonly discountType: string;
    readonly sort: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{ readonly coupons: readonly CouponDto[]; readonly pagination: PaginationMeta }> {
    const filter: Record<string, unknown> = {};

    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['$or'] = [
        { code: { $regex: escaped, $options: 'i' } },
        { name: { $regex: escaped, $options: 'i' } },
      ];
    }

    if (query.status && ['active', 'paused', 'expired', 'archived'].includes(query.status)) {
      if (query.status === 'expired') {
        filter['$or'] = [
          { status: 'expired' },
          { status: 'active', expiresAt: { $lte: new Date() } },
        ];
      } else {
        filter['status'] = query.status;
      }
    }

    if (
      query.discountType &&
      ['percentage', 'fixed_amount', 'free_shipping'].includes(query.discountType)
    ) {
      filter['discountType'] = query.discountType;
    }

    let sortObj: Record<string, 1 | -1> = { createdAt: -1 };
    if (query.sort === 'code_asc') sortObj = { code: 1 };
    else if (query.sort === 'usage_desc') sortObj = { currentUsageCount: -1, createdAt: -1 };
    else if (query.sort === 'expiry_asc') sortObj = { expiresAt: 1 };

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      CouponModel.find(filter).sort(sortObj).skip(skip).limit(query.limit).exec(),
      CouponModel.countDocuments(filter).exec(),
    ]);

    return {
      coupons: docs.map(mapCouponToDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  public async getCouponById(couponId: string): Promise<CouponDto> {
    const doc = await CouponModel.findById(couponId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Coupon not found.');
    }
    return mapCouponToDto(doc);
  }

  public async createCoupon(
    actorUserId: string,
    payload: {
      readonly name: string;
      readonly code?: string;
      readonly autoGenerateCode?: boolean;
      readonly bulkCount?: number;
      readonly codePrefix?: string;
      readonly description: string;
      readonly discountType: 'percentage' | 'fixed_amount' | 'free_shipping';
      readonly discountValue: number;
      readonly discountValuePaise?: number;
      readonly maxDiscountPaise: number | null;
      readonly minCartAmountPaise: number;
      readonly minItemCount: number;
      readonly applicableProductIds: readonly string[];
      readonly applicableCategoryIds: readonly string[];
      readonly applicableBrandIds: readonly string[];
      readonly excludedProductIds: readonly string[];
      readonly excludedCategoryIds: readonly string[];
      readonly excludedBrandIds: readonly string[];
      readonly startsAt: Date;
      readonly expiresAt: Date;
      readonly totalUsageLimit: number | null;
      readonly perCustomerUsageLimit: number | null;
      readonly firstOrderOnly: boolean;
      readonly newCustomerOnly: boolean;
      readonly allowedCustomerIds: readonly string[];
      readonly allowedCustomerRoles: readonly string[];
      readonly isStackable: boolean;
      readonly stackWithAutoCampaigns: boolean;
      readonly priority: number;
      readonly isPubliclyListed: boolean;
      readonly status: CouponStatus;
    },
  ): Promise<{ readonly coupons: readonly CouponDto[]; readonly coupon: CouponDto }> {
    const storedDiscountValue =
      payload.discountType === 'fixed_amount'
        ? (payload.discountValuePaise ?? Math.round(payload.discountValue * 100))
        : payload.discountType === 'free_shipping'
          ? 0
          : payload.discountValue;

    const countToCreate = payload.bulkCount ?? 1;
    const batchCode =
      countToCreate > 1 ? `BATCH-${crypto.randomBytes(3).toString('hex').toUpperCase()}` : null;
    const codes: string[] = [];

    if (countToCreate > 1 || payload.autoGenerateCode || !payload.code) {
      const seen = new Set<string>();
      for (let i = 0; i < countToCreate; i += 1) {
        let candidate = generateSecureCode(payload.codePrefix ?? 'PROMO');
        while (seen.has(candidate)) {
          candidate = generateSecureCode(payload.codePrefix ?? 'PROMO');
        }
        seen.add(candidate);
        codes.push(candidate);
      }
    } else {
      codes.push(normalizeCouponCode(payload.code));
    }

    const existing = await CouponModel.findOne({ code: { $in: codes } })
      .lean()
      .exec();
    if (existing) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Coupon code "${existing.code}" already exists.`, [
        { field: 'code', message: 'DUPLICATE_COUPON_CODE' },
      ]);
    }

    const docsToCreate: Array<Partial<ICouponDocument>> = codes.map((code, idx) => ({
      name: countToCreate > 1 ? `${payload.name} #${idx + 1}` : payload.name,
      code,
      description: payload.description,
      discountType: payload.discountType,
      discountValue: storedDiscountValue,
      maxDiscountPaise: payload.maxDiscountPaise,
      minCartAmountPaise: payload.minCartAmountPaise,
      minItemCount: payload.minItemCount,
      applicableProducts: toObjectIds(payload.applicableProductIds),
      applicableCategories: toObjectIds(payload.applicableCategoryIds),
      applicableBrands: toObjectIds(payload.applicableBrandIds),
      excludedProducts: toObjectIds(payload.excludedProductIds),
      excludedCategories: toObjectIds(payload.excludedCategoryIds),
      excludedBrands: toObjectIds(payload.excludedBrandIds),
      startsAt: payload.startsAt,
      expiresAt: payload.expiresAt,
      totalUsageLimit: payload.totalUsageLimit,
      perCustomerUsageLimit: payload.perCustomerUsageLimit,
      currentUsageCount: 0,
      firstOrderOnly: payload.firstOrderOnly,
      newCustomerOnly: payload.newCustomerOnly,
      allowedCustomerIds: toObjectIds(payload.allowedCustomerIds),
      allowedCustomerRoles: [
        ...payload.allowedCustomerRoles,
      ] as ICouponDocument['allowedCustomerRoles'],
      isStackable: payload.isStackable,
      stackWithAutoCampaigns: payload.stackWithAutoCampaigns,
      priority: payload.priority,
      isPubliclyListed: payload.isPubliclyListed,
      status: payload.status,
      campaignBatchCode: batchCode,
      createdBy: new mongoose.Types.ObjectId(actorUserId),
      updatedBy: new mongoose.Types.ObjectId(actorUserId),
    }));

    const inserted = await CouponModel.insertMany(docsToCreate);
    const dtos = inserted.map((doc) => mapCouponToDto(doc as unknown as ICouponDocument));

    await AuthAuditLogModel.create({
      eventType: countToCreate > 1 ? 'coupon_bulk_generated' : 'coupon_created',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action:
        countToCreate > 1
          ? `Bulk generated ${dtos.length} coupons (${batchCode})`
          : `Created coupon ${dtos[0]?.code}`,
      targetResource: `coupon:${dtos[0]?.id ?? 'bulk'}`,
      outcome: 'success',
    }).catch(() => undefined);

    return { coupons: dtos, coupon: dtos[0]! };
  }

  public async updateCoupon(
    actorUserId: string,
    couponId: string,
    payload: Record<string, unknown>,
  ): Promise<CouponDto> {
    const doc = await CouponModel.findById(couponId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Coupon not found.');
    }

    if (typeof payload['name'] === 'string') doc.name = payload['name'];
    if (typeof payload['code'] === 'string') {
      const normalized = normalizeCouponCode(payload['code']);
      const conflict = await CouponModel.findOne({ code: normalized, _id: { $ne: doc._id } })
        .lean()
        .exec();
      if (conflict) {
        throw new ApiError(HTTP_STATUS.CONFLICT, `Coupon code "${normalized}" already exists.`);
      }
      doc.code = normalized;
    }
    if (typeof payload['description'] === 'string') doc.description = payload['description'];
    if (typeof payload['discountType'] === 'string') {
      doc.discountType = payload['discountType'] as ICouponDocument['discountType'];
    }
    if (
      typeof payload['discountValue'] === 'number' ||
      typeof payload['discountValuePaise'] === 'number'
    ) {
      doc.discountValue =
        doc.discountType === 'fixed_amount'
          ? Number(payload['discountValuePaise']) ||
            Math.round(Number(payload['discountValue'] ?? 0) * 100)
          : doc.discountType === 'free_shipping'
            ? 0
            : Number(payload['discountValue'] ?? doc.discountValue);
    }
    if (payload['maxDiscountPaise'] !== undefined) {
      doc.maxDiscountPaise = (payload['maxDiscountPaise'] as number | null) ?? null;
    }
    if (typeof payload['minCartAmountPaise'] === 'number') {
      doc.minCartAmountPaise = payload['minCartAmountPaise'];
    }
    if (typeof payload['minItemCount'] === 'number') doc.minItemCount = payload['minItemCount'];
    if (Array.isArray(payload['applicableProductIds'])) {
      doc.applicableProducts = toObjectIds(payload['applicableProductIds'] as string[]);
    }
    if (Array.isArray(payload['applicableCategoryIds'])) {
      doc.applicableCategories = toObjectIds(payload['applicableCategoryIds'] as string[]);
    }
    if (Array.isArray(payload['applicableBrandIds'])) {
      doc.applicableBrands = toObjectIds(payload['applicableBrandIds'] as string[]);
    }
    if (Array.isArray(payload['excludedProductIds'])) {
      doc.excludedProducts = toObjectIds(payload['excludedProductIds'] as string[]);
    }
    if (Array.isArray(payload['excludedCategoryIds'])) {
      doc.excludedCategories = toObjectIds(payload['excludedCategoryIds'] as string[]);
    }
    if (Array.isArray(payload['excludedBrandIds'])) {
      doc.excludedBrands = toObjectIds(payload['excludedBrandIds'] as string[]);
    }
    if (payload['startsAt'] instanceof Date) doc.startsAt = payload['startsAt'];
    if (payload['expiresAt'] instanceof Date) doc.expiresAt = payload['expiresAt'];
    if (doc.expiresAt.getTime() <= doc.startsAt.getTime()) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Expiration date must be after start date.');
    }
    if (payload['totalUsageLimit'] !== undefined) {
      doc.totalUsageLimit = (payload['totalUsageLimit'] as number | null) ?? null;
    }
    if (payload['perCustomerUsageLimit'] !== undefined) {
      doc.perCustomerUsageLimit = (payload['perCustomerUsageLimit'] as number | null) ?? null;
    }
    if (typeof payload['firstOrderOnly'] === 'boolean')
      doc.firstOrderOnly = payload['firstOrderOnly'];
    if (typeof payload['newCustomerOnly'] === 'boolean')
      doc.newCustomerOnly = payload['newCustomerOnly'];
    if (Array.isArray(payload['allowedCustomerIds'])) {
      doc.allowedCustomerIds = toObjectIds(payload['allowedCustomerIds'] as string[]);
    }
    if (Array.isArray(payload['allowedCustomerRoles'])) {
      doc.allowedCustomerRoles = payload[
        'allowedCustomerRoles'
      ] as ICouponDocument['allowedCustomerRoles'];
    }
    if (typeof payload['isStackable'] === 'boolean') doc.isStackable = payload['isStackable'];
    if (typeof payload['stackWithAutoCampaigns'] === 'boolean') {
      doc.stackWithAutoCampaigns = payload['stackWithAutoCampaigns'];
    }
    if (typeof payload['priority'] === 'number') doc.priority = payload['priority'];
    if (typeof payload['isPubliclyListed'] === 'boolean') {
      doc.isPubliclyListed = payload['isPubliclyListed'];
    }
    if (typeof payload['status'] === 'string') {
      doc.status = payload['status'] as CouponStatus;
    }

    doc.updatedBy = new mongoose.Types.ObjectId(actorUserId);
    await doc.save();

    await AuthAuditLogModel.create({
      eventType: 'coupon_updated',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Updated coupon ${doc.code}`,
      targetResource: `coupon:${doc._id.toString()}`,
      outcome: 'success',
    }).catch(() => undefined);

    return mapCouponToDto(doc);
  }

  public async updateCouponStatus(
    actorUserId: string,
    couponId: string,
    status: CouponStatus,
  ): Promise<CouponDto> {
    const doc = await CouponModel.findByIdAndUpdate(
      couponId,
      { $set: { status, updatedBy: new mongoose.Types.ObjectId(actorUserId) } },
      { returnDocument: 'after' },
    ).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Coupon not found.');
    }

    await AuthAuditLogModel.create({
      eventType: status === 'archived' ? 'coupon_archived' : 'coupon_status_updated',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Changed coupon ${doc.code} status to ${status}`,
      targetResource: `coupon:${couponId}`,
      outcome: 'success',
    }).catch(() => undefined);

    return mapCouponToDto(doc);
  }

  public async listCouponRedemptions(
    couponId: string,
    page: number,
    limit: number,
  ): Promise<{
    readonly redemptions: readonly CouponRedemptionDto[];
    readonly pagination: PaginationMeta;
  }> {
    const coupon = await CouponModel.findById(couponId).lean().exec();
    if (!coupon) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Coupon not found.');
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CouponRedemptionModel.find({ coupon: new mongoose.Types.ObjectId(couponId) })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      CouponRedemptionModel.countDocuments({
        coupon: new mongoose.Types.ObjectId(couponId),
      }).exec(),
    ]);

    return {
      redemptions: docs.map(mapCouponRedemptionToDto),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  // Promotional Campaigns CRUD + Analytics
  public async listCampaigns(query: {
    readonly search: string;
    readonly status: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly promotions: readonly PromotionCampaignDto[];
    readonly pagination: PaginationMeta;
  }> {
    const filter: Record<string, unknown> = {};
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['$or'] = [
        { name: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
      ];
    }
    if (query.status && ['active', 'paused', 'expired', 'archived'].includes(query.status)) {
      if (query.status === 'expired') {
        filter['$or'] = [
          { status: 'expired' },
          { status: 'active', expiresAt: { $lte: new Date() } },
        ];
      } else {
        filter['status'] = query.status;
      }
    }

    const skip = (query.page - 1) * query.limit;
    const [docs, total] = await Promise.all([
      PromotionCampaignModel.find(filter)
        .sort({ priority: -1, createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .exec(),
      PromotionCampaignModel.countDocuments(filter).exec(),
    ]);

    return {
      promotions: docs.map(mapCampaignToDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  public async getCampaignById(promotionId: string): Promise<PromotionCampaignDto> {
    const doc = await PromotionCampaignModel.findById(promotionId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Promotional campaign not found.');
    }
    return mapCampaignToDto(doc);
  }

  public async createCampaign(
    actorUserId: string,
    payload: Record<string, unknown>,
  ): Promise<PromotionCampaignDto> {
    const name = String(payload['name']);
    const baseSlug =
      typeof payload['slug'] === 'string' && payload['slug'] ? payload['slug'] : slugifyName(name);
    let slug = baseSlug || `promo-${Date.now()}`;
    const existingSlug = await PromotionCampaignModel.findOne({ slug }).lean().exec();
    if (existingSlug) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const discountMode = payload['discountMode'] as IPromotionCampaignDocument['discountMode'];
    const storedDiscountValue =
      discountMode === 'fixed_amount'
        ? Number(payload['discountValuePaise']) ||
          Math.round(Number(payload['discountValue'] ?? 0) * 100)
        : discountMode === 'percentage'
          ? Number(payload['discountValue'] ?? 0)
          : 0;

    const created = await new PromotionCampaignModel({
      name,
      slug,
      description: typeof payload['description'] === 'string' ? payload['description'] : '',
      promotionType: payload['promotionType'] as IPromotionCampaignDocument['promotionType'],
      discountMode,
      discountValue: storedDiscountValue,
      maxDiscountPaise: (payload['maxDiscountPaise'] as number | null) ?? null,
      buyQuantity: (payload['buyQuantity'] as number | null) ?? null,
      getQuantity: (payload['getQuantity'] as number | null) ?? null,
      getDiscountPercent: (payload['getDiscountPercent'] as number | null) ?? null,
      maxFreeQuantity: (payload['maxFreeQuantity'] as number | null) ?? null,
      minPurchasePaise: Number(payload['minPurchasePaise'] ?? 0),
      minQuantity: Number(payload['minQuantity'] ?? 0),
      applicableProducts: toObjectIds(payload['applicableProductIds'] as string[]),
      applicableCategories: toObjectIds(payload['applicableCategoryIds'] as string[]),
      applicableBrands: toObjectIds(payload['applicableBrandIds'] as string[]),
      excludedProducts: toObjectIds(payload['excludedProductIds'] as string[]),
      excludedCategories: toObjectIds(payload['excludedCategoryIds'] as string[]),
      excludedBrands: toObjectIds(payload['excludedBrandIds'] as string[]),
      startsAt: payload['startsAt'] as Date,
      expiresAt: payload['expiresAt'] as Date,
      priority: Number(payload['priority'] ?? 100),
      stackable: payload['stackable'] !== false,
      status: (payload['status'] as PromotionCampaignStatus) ?? 'active',
      totalUsageLimit: (payload['totalUsageLimit'] as number | null) ?? null,
      perCustomerUsageLimit: (payload['perCustomerUsageLimit'] as number | null) ?? null,
      firstOrderOnly: Boolean(payload['firstOrderOnly']),
      newCustomerOnly: Boolean(payload['newCustomerOnly']),
      displayConfig: (payload['displayConfig'] as IPromotionCampaignDocument['displayConfig']) ?? {
        badgeText: null,
        highlightOnHomepage: false,
        showOnProductPage: true,
        ctaLabel: null,
        ctaUrl: null,
      },
      createdBy: new mongoose.Types.ObjectId(actorUserId),
      updatedBy: new mongoose.Types.ObjectId(actorUserId),
    }).save();
    publicCatalogCache.invalidatePromotions();

    await AuthAuditLogModel.create({
      eventType: 'promotion_created',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Created promotional campaign ${created.name}`,
      targetResource: `promotion:${created._id.toString()}`,
      outcome: 'success',
    }).catch(() => undefined);

    return mapCampaignToDto(created);
  }

  public async updateCampaign(
    actorUserId: string,
    promotionId: string,
    payload: Record<string, unknown>,
  ): Promise<PromotionCampaignDto> {
    const doc = await PromotionCampaignModel.findById(promotionId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Promotional campaign not found.');
    }

    if (typeof payload['name'] === 'string') doc.name = payload['name'];
    if (typeof payload['description'] === 'string') doc.description = payload['description'];
    if (typeof payload['promotionType'] === 'string') {
      doc.promotionType = payload['promotionType'] as IPromotionCampaignDocument['promotionType'];
    }
    if (typeof payload['discountMode'] === 'string') {
      doc.discountMode = payload['discountMode'] as IPromotionCampaignDocument['discountMode'];
    }
    if (
      typeof payload['discountValue'] === 'number' ||
      typeof payload['discountValuePaise'] === 'number'
    ) {
      doc.discountValue =
        doc.discountMode === 'fixed_amount'
          ? Number(payload['discountValuePaise']) ||
            Math.round(Number(payload['discountValue'] ?? 0) * 100)
          : doc.discountMode === 'percentage'
            ? Number(payload['discountValue'] ?? doc.discountValue)
            : 0;
    }
    if (payload['maxDiscountPaise'] !== undefined) {
      doc.maxDiscountPaise = (payload['maxDiscountPaise'] as number | null) ?? null;
    }
    if (payload['buyQuantity'] !== undefined)
      doc.buyQuantity = (payload['buyQuantity'] as number | null) ?? null;
    if (payload['getQuantity'] !== undefined)
      doc.getQuantity = (payload['getQuantity'] as number | null) ?? null;
    if (payload['getDiscountPercent'] !== undefined) {
      doc.getDiscountPercent = (payload['getDiscountPercent'] as number | null) ?? null;
    }
    if (payload['maxFreeQuantity'] !== undefined) {
      doc.maxFreeQuantity = (payload['maxFreeQuantity'] as number | null) ?? null;
    }
    if (typeof payload['minPurchasePaise'] === 'number')
      doc.minPurchasePaise = payload['minPurchasePaise'];
    if (typeof payload['minQuantity'] === 'number') doc.minQuantity = payload['minQuantity'];
    if (Array.isArray(payload['applicableProductIds'])) {
      doc.applicableProducts = toObjectIds(payload['applicableProductIds'] as string[]);
    }
    if (Array.isArray(payload['applicableCategoryIds'])) {
      doc.applicableCategories = toObjectIds(payload['applicableCategoryIds'] as string[]);
    }
    if (Array.isArray(payload['applicableBrandIds'])) {
      doc.applicableBrands = toObjectIds(payload['applicableBrandIds'] as string[]);
    }
    if (Array.isArray(payload['excludedProductIds'])) {
      doc.excludedProducts = toObjectIds(payload['excludedProductIds'] as string[]);
    }
    if (Array.isArray(payload['excludedCategoryIds'])) {
      doc.excludedCategories = toObjectIds(payload['excludedCategoryIds'] as string[]);
    }
    if (Array.isArray(payload['excludedBrandIds'])) {
      doc.excludedBrands = toObjectIds(payload['excludedBrandIds'] as string[]);
    }
    if (payload['startsAt'] instanceof Date) doc.startsAt = payload['startsAt'];
    if (payload['expiresAt'] instanceof Date) doc.expiresAt = payload['expiresAt'];
    if (doc.expiresAt.getTime() <= doc.startsAt.getTime()) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Campaign end date must be after start date.');
    }
    if (typeof payload['priority'] === 'number') doc.priority = payload['priority'];
    if (typeof payload['stackable'] === 'boolean') doc.stackable = payload['stackable'];
    if (typeof payload['status'] === 'string') {
      doc.status = payload['status'] as PromotionCampaignStatus;
    }
    if (payload['totalUsageLimit'] !== undefined) {
      doc.totalUsageLimit = (payload['totalUsageLimit'] as number | null) ?? null;
    }
    if (payload['perCustomerUsageLimit'] !== undefined) {
      doc.perCustomerUsageLimit = (payload['perCustomerUsageLimit'] as number | null) ?? null;
    }
    if (typeof payload['firstOrderOnly'] === 'boolean')
      doc.firstOrderOnly = payload['firstOrderOnly'];
    if (typeof payload['newCustomerOnly'] === 'boolean')
      doc.newCustomerOnly = payload['newCustomerOnly'];
    if (payload['displayConfig'] && typeof payload['displayConfig'] === 'object') {
      const cfg = payload['displayConfig'] as Record<string, unknown>;
      doc.displayConfig = {
        badgeText:
          typeof cfg['badgeText'] === 'string' ? cfg['badgeText'] : doc.displayConfig.badgeText,
        highlightOnHomepage:
          typeof cfg['highlightOnHomepage'] === 'boolean'
            ? cfg['highlightOnHomepage']
            : doc.displayConfig.highlightOnHomepage,
        showOnProductPage:
          typeof cfg['showOnProductPage'] === 'boolean'
            ? cfg['showOnProductPage']
            : doc.displayConfig.showOnProductPage,
        ctaLabel:
          typeof cfg['ctaLabel'] === 'string' ? cfg['ctaLabel'] : doc.displayConfig.ctaLabel,
        ctaUrl: typeof cfg['ctaUrl'] === 'string' ? cfg['ctaUrl'] : doc.displayConfig.ctaUrl,
      };
    }

    doc.updatedBy = new mongoose.Types.ObjectId(actorUserId);
    await doc.save();
    publicCatalogCache.invalidatePromotions();

    await AuthAuditLogModel.create({
      eventType: 'promotion_updated',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Updated promotional campaign ${doc.name}`,
      targetResource: `promotion:${promotionId}`,
      outcome: 'success',
    }).catch(() => undefined);

    return mapCampaignToDto(doc);
  }

  public async updateCampaignStatus(
    actorUserId: string,
    promotionId: string,
    status: PromotionCampaignStatus,
  ): Promise<PromotionCampaignDto> {
    const doc = await PromotionCampaignModel.findByIdAndUpdate(
      promotionId,
      { $set: { status, updatedBy: new mongoose.Types.ObjectId(actorUserId) } },
      { returnDocument: 'after' },
    ).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Promotional campaign not found.');
    }
    publicCatalogCache.invalidatePromotions();

    await AuthAuditLogModel.create({
      eventType: status === 'archived' ? 'promotion_archived' : 'promotion_status_updated',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Changed campaign ${doc.name} status to ${status}`,
      targetResource: `promotion:${promotionId}`,
      outcome: 'success',
    }).catch(() => undefined);

    if (status === 'active') {
      void this.notifyOptedInCustomersOfCampaign(doc).catch(() => undefined);
    }

    return mapCampaignToDto(doc);
  }

  private async notifyOptedInCustomersOfCampaign(
    campaign: IPromotionCampaignDocument,
  ): Promise<void> {
    const optedInUsers = await UserModel.find({
      accountStatus: 'active',
      $or: [
        { 'notificationPreferences.promotionalEmails': true },
        { 'preferences.marketingEmails': true },
      ],
    })
      .select('_id')
      .limit(200)
      .lean()
      .exec();

    const campaignId = campaign._id.toString();
    for (const user of optedInUsers) {
      void notificationDispatcherService.publishUserNotificationSafely({
        eventKey: 'promotion.campaign_launched',
        userId: user._id.toString(),
        aggregateType: 'promotion',
        aggregateId: campaignId,
        idempotencyKey: `promotion.campaign_launched:${campaignId}:${user._id.toString()}`,
        vars: {
          campaignName: campaign.name,
          campaignDescription: campaign.description || 'Explore our latest limited-time offers.',
        },
        actionUrl: '/promotions',
      });
    }
  }

  public async uploadCampaignBanner(
    actorUserId: string,
    promotionId: string,
    file: Express.Multer.File,
    altText?: string,
  ): Promise<PromotionCampaignDto> {
    const doc = await PromotionCampaignModel.findById(promotionId).exec();
    if (!doc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Promotional campaign not found.');
    }

    const validated = validateCatalogImageBuffer({
      originalName: file.originalname,
      declaredMimeType: file.mimetype,
      buffer: file.buffer,
    });

    const oldStorageKey = doc.bannerImage?.storageKey ?? null;
    const saved = await localStorageProvider.savePromotionMedia({
      buffer: validated.buffer,
      extension: validated.extension,
      mimeType: validated.mimeType,
    });

    doc.bannerImage = {
      url: saved.publicUrl,
      alt: altText?.trim() || doc.name,
      storageKey: saved.storageKey,
    };
    doc.updatedBy = new mongoose.Types.ObjectId(actorUserId);
    await doc.save();
    publicCatalogCache.invalidatePromotions();

    if (oldStorageKey) {
      await localStorageProvider.deleteObject(oldStorageKey).catch(() => undefined);
    }

    await AuthAuditLogModel.create({
      eventType: 'promotion_banner_updated',
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
      action: `Updated banner for campaign ${doc.name}`,
      targetResource: `promotion:${promotionId}`,
      outcome: 'success',
    }).catch(() => undefined);

    return mapCampaignToDto(doc);
  }

  public async getPromotionAnalytics(): Promise<{
    readonly overview: {
      readonly totalCoupons: number;
      readonly activeCoupons: number;
      readonly totalCampaigns: number;
      readonly activeCampaigns: number;
      readonly confirmedCouponRedemptions: number;
      readonly totalCouponDiscountPaise: number;
      readonly totalCouponDiscount: number;
      readonly totalAutomaticDiscountPaise: number;
      readonly totalAutomaticDiscount: number;
      readonly discountedOrdersCount: number;
    };
    readonly campaigns: readonly CampaignPerformanceDto[];
  }> {
    const now = new Date();
    const [
      totalCoupons,
      activeCoupons,
      totalCampaigns,
      activeCampaigns,
      redemptionStats,
      orderDiscountStats,
      campaignDocs,
      campaignOrderStats,
    ] = await Promise.all([
      CouponModel.countDocuments({ status: { $ne: 'archived' } }).exec(),
      CouponModel.countDocuments({
        status: 'active',
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      }).exec(),
      PromotionCampaignModel.countDocuments({ status: { $ne: 'archived' } }).exec(),
      PromotionCampaignModel.countDocuments({
        status: 'active',
        startsAt: { $lte: now },
        expiresAt: { $gte: now },
      }).exec(),
      CouponRedemptionModel.aggregate<{
        count: number;
        totalDiscountPaise: number;
      }>([
        { $match: { status: 'confirmed' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalDiscountPaise: {
              $sum: { $add: ['$discountAmountPaise', '$shippingDiscountPaise'] },
            },
          },
        },
      ]).exec(),
      OrderModel.aggregate<{
        discountedOrdersCount: number;
        totalAutoPaise: number;
      }>([
        {
          $match: {
            fulfillmentStatus: { $ne: 'cancelled' },
            $or: [
              { 'pricing.couponDiscountPaise': { $gt: 0 } },
              { 'pricing.automaticDiscountPaise': { $gt: 0 } },
              { 'pricing.shippingDiscountPaise': { $gt: 0 } },
            ],
          },
        },
        {
          $group: {
            _id: null,
            discountedOrdersCount: { $sum: 1 },
            totalAutoPaise: { $sum: { $ifNull: ['$pricing.automaticDiscountPaise', 0] } },
          },
        },
      ]).exec(),
      PromotionCampaignModel.find({ status: { $ne: 'archived' } })
        .sort({ priority: -1, createdAt: -1 })
        .limit(50)
        .exec(),
      OrderModel.aggregate<{
        _id: string;
        confirmedOrders: number;
        totalDiscountPaise: number;
        totalRevenuePaise: number;
      }>([
        {
          $match: {
            fulfillmentStatus: { $ne: 'cancelled' },
            'appliedCampaignSnapshots.0': { $exists: true },
          },
        },
        { $unwind: '$appliedCampaignSnapshots' },
        {
          $group: {
            _id: '$appliedCampaignSnapshots.campaignId',
            confirmedOrders: { $sum: 1 },
            totalDiscountPaise: {
              $sum: {
                $add: [
                  { $ifNull: ['$appliedCampaignSnapshots.discountAmountPaise', 0] },
                  { $ifNull: ['$appliedCampaignSnapshots.shippingDiscountPaise', 0] },
                ],
              },
            },
            totalRevenuePaise: { $sum: '$pricing.grandTotalPaise' },
          },
        },
      ]).exec(),
    ]);

    const statsByCampaignId = new Map(campaignOrderStats.map((row) => [row._id, row]));
    const rStats = redemptionStats[0];
    const oStats = orderDiscountStats[0];

    const campaigns: CampaignPerformanceDto[] = campaignDocs.map((c) => {
      const id = c._id.toString();
      const row = statsByCampaignId.get(id);
      const totalDiscountPaise = row?.totalDiscountPaise ?? 0;
      const totalRevenueInfluencedPaise = row?.totalRevenuePaise ?? 0;
      const confirmedOrders = row?.confirmedOrders ?? 0;

      return {
        campaignId: id,
        name: c.name,
        promotionType: c.promotionType,
        status: c.status,
        totalRedemptions: c.currentUsageCount,
        confirmedOrders,
        totalDiscountPaise,
        totalDiscount: paiseToRupees(totalDiscountPaise),
        totalRevenueInfluencedPaise,
        totalRevenueInfluenced: paiseToRupees(totalRevenueInfluencedPaise),
        usageLimit: c.totalUsageLimit,
        remainingCapacity:
          c.totalUsageLimit !== null ? Math.max(0, c.totalUsageLimit - c.currentUsageCount) : null,
        startsAt: c.startsAt.toISOString(),
        expiresAt: c.expiresAt.toISOString(),
      };
    });

    const totalCouponDiscountPaise = rStats?.totalDiscountPaise ?? 0;
    const totalAutomaticDiscountPaise = oStats?.totalAutoPaise ?? 0;

    return {
      overview: {
        totalCoupons,
        activeCoupons,
        totalCampaigns,
        activeCampaigns,
        confirmedCouponRedemptions: rStats?.count ?? 0,
        totalCouponDiscountPaise,
        totalCouponDiscount: paiseToRupees(totalCouponDiscountPaise),
        totalAutomaticDiscountPaise,
        totalAutomaticDiscount: paiseToRupees(totalAutomaticDiscountPaise),
        discountedOrdersCount: oStats?.discountedOrdersCount ?? 0,
      },
      campaigns,
    };
  }
}

export const adminPromotionService = new AdminPromotionService();
