import type { Request } from 'express';
import mongoose from 'mongoose';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import {
  buildReturnPolicySnapshot,
  mapReturnPolicyToDto,
  ReturnPolicyModel,
  type IReturnPolicyDocument,
} from '../models/return-policy.model';
import type {
  ReturnPolicyDto,
  ReturnPolicySnapshotDto,
  ReturnReasonOptionDto,
} from '../types/return.types';
import { validateReturnPolicyPayload } from '../validators/return.validator';

export const BASELINE_RETURN_REASONS: readonly ReturnReasonOptionDto[] = [
  {
    code: 'defective_or_not_working',
    label: 'Item arrived defective or not working',
    requiresEvidence: true,
    sellerPaidShippingEligible: true,
  },
  {
    code: 'damaged_in_transit',
    label: 'Product or packaging arrived physically damaged',
    requiresEvidence: true,
    sellerPaidShippingEligible: true,
  },
  {
    code: 'wrong_item_received',
    label: 'Wrong item, color, or variant delivered',
    requiresEvidence: true,
    sellerPaidShippingEligible: true,
  },
  {
    code: 'missing_parts_or_accessories',
    label: 'Missing parts or included accessories',
    requiresEvidence: false,
    sellerPaidShippingEligible: true,
  },
  {
    code: 'quality_not_as_expected',
    label: 'Product quality not as expected',
    requiresEvidence: false,
    sellerPaidShippingEligible: false,
  },
  {
    code: 'changed_mind',
    label: 'No longer needed / ordered by mistake',
    requiresEvidence: false,
    sellerPaidShippingEligible: false,
  },
];

export class ReturnPolicyService {
  public async ensureDefaultPolicyDocument(): Promise<IReturnPolicyDocument> {
    const existingDefault = await ReturnPolicyModel.findOne({ isActive: true, isDefault: true })
      .sort({ priority: -1, createdAt: 1 })
      .exec();
    if (existingDefault) {
      return existingDefault;
    }

    const anyActive = await ReturnPolicyModel.findOne({ isActive: true })
      .sort({ priority: -1, createdAt: 1 })
      .exec();
    if (anyActive) {
      return anyActive;
    }

    return ReturnPolicyModel.create({
      name: 'Standard Store Return Policy',
      isDefault: true,
      isActive: true,
      priority: 1,
      returnWindowDays: 14,
      eligibleCategories: [],
      eligibleProducts: [],
      nonReturnableProducts: [],
      allowedReasons: [...BASELINE_RETURN_REASONS],
      conditionRequirements: [
        'Product must include original tags, manuals, and accessories.',
        'Serial numbers or safety seals must be verifiable for electronics.',
      ],
      allowOpenedProducts: true,
      allowPartialReturns: true,
      returnShippingPayer: 'conditional_seller_on_defect',
      refundMethodRules: {
        allowOriginalPaymentRefund: true,
        shippingRefundableOnSellerPaid: true,
        restockingFeePercentage: 0,
      },
      restoreCouponOnFullPreShipCancel: false,
    });
  }

  public async listPolicies(): Promise<readonly ReturnPolicyDto[]> {
    await this.ensureDefaultPolicyDocument();
    const docs = await ReturnPolicyModel.find({})
      .sort({ priority: -1, isDefault: -1, createdAt: -1 })
      .exec();
    return docs.map(mapReturnPolicyToDto);
  }

  public async getActivePolicies(): Promise<IReturnPolicyDocument[]> {
    await this.ensureDefaultPolicyDocument();
    return ReturnPolicyModel.find({ isActive: true })
      .sort({ priority: -1, isDefault: -1, updatedAt: -1 })
      .exec();
  }

  public resolvePolicyFromList(
    policies: readonly IReturnPolicyDocument[],
    productId: string,
    categoryId: string | null,
  ): IReturnPolicyDocument | null {
    // Priority order: explicit non-returnable / eligible product match -> category match -> default
    const specificProductMatch = policies.find(
      (p) =>
        p.nonReturnableProducts.some((id) => id.toString() === productId) ||
        p.eligibleProducts.some((id) => id.toString() === productId),
    );
    if (specificProductMatch) {
      return specificProductMatch;
    }

    if (categoryId) {
      const categoryMatch = policies.find((p) =>
        p.eligibleCategories.some((id) => id.toString() === categoryId),
      );
      if (categoryMatch) {
        return categoryMatch;
      }
    }

    return policies.find((p) => p.isDefault) ?? policies[0] ?? null;
  }

  public async resolveSnapshotForProduct(
    productId: string,
    categoryId: string | null,
  ): Promise<{ readonly doc: IReturnPolicyDocument; readonly snapshot: ReturnPolicySnapshotDto }> {
    const policies = await this.getActivePolicies();
    const matched = this.resolvePolicyFromList(policies, productId, categoryId);
    const doc = matched ?? (await this.ensureDefaultPolicyDocument());
    return {
      doc,
      snapshot: buildReturnPolicySnapshot(doc),
    };
  }

  public async createPolicy(
    body: Record<string, unknown>,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnPolicyDto> {
    const input = validateReturnPolicyPayload(body);

    if (input.isDefault) {
      await ReturnPolicyModel.updateMany(
        { isDefault: true },
        { $set: { isDefault: false } },
      ).exec();
    }

    const toObjIds = (ids: readonly string[]) =>
      ids.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id));

    const created = await ReturnPolicyModel.create({
      name: input.name,
      isDefault: input.isDefault,
      isActive: input.isActive,
      priority: input.priority,
      returnWindowDays: input.returnWindowDays,
      eligibleCategories: toObjIds(input.eligibleCategoryIds),
      eligibleProducts: toObjIds(input.eligibleProductIds),
      nonReturnableProducts: toObjIds(input.nonReturnableProductIds),
      allowedReasons:
        input.allowedReasons.length > 0 ? [...input.allowedReasons] : [...BASELINE_RETURN_REASONS],
      conditionRequirements: [...input.conditionRequirements],
      allowOpenedProducts: input.allowOpenedProducts,
      allowPartialReturns: input.allowPartialReturns,
      returnShippingPayer: input.returnShippingPayer,
      refundMethodRules: input.refundMethodRules,
      restoreCouponOnFullPreShipCancel: input.restoreCouponOnFullPreShipCancel,
      updatedBy: new mongoose.Types.ObjectId(actor.id),
    });

    await recordSecurityAuditEvent(req, {
      eventType: 'return_policy_created',
      actorUserId: actor.id,
      action: 'admin_create_return_policy',
      targetResource: `return_policy:${created._id.toString()}`,
      outcome: 'success',
      reason: `Created return policy "${created.name}" (${created.returnWindowDays}d window)`,
    });

    return mapReturnPolicyToDto(created);
  }

  public async updatePolicy(
    policyId: string,
    body: Record<string, unknown>,
    actor: AuthorizedSubject,
    req: Request,
  ): Promise<ReturnPolicyDto> {
    if (!mongoose.isValidObjectId(policyId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid return policy ID');
    }
    const existing = await ReturnPolicyModel.findById(policyId).exec();
    if (!existing) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Return policy not found');
    }

    const mergedBody: Record<string, unknown> = {
      name: body['name'] ?? existing.name,
      isDefault: body['isDefault'] !== undefined ? body['isDefault'] : existing.isDefault,
      isActive: body['isActive'] !== undefined ? body['isActive'] : existing.isActive,
      priority: body['priority'] !== undefined ? body['priority'] : existing.priority,
      returnWindowDays:
        body['returnWindowDays'] !== undefined
          ? body['returnWindowDays']
          : existing.returnWindowDays,
      eligibleCategoryIds:
        body['eligibleCategoryIds'] ?? existing.eligibleCategories.map((id) => id.toString()),
      eligibleProductIds:
        body['eligibleProductIds'] ?? existing.eligibleProducts.map((id) => id.toString()),
      nonReturnableProductIds:
        body['nonReturnableProductIds'] ??
        existing.nonReturnableProducts.map((id) => id.toString()),
      allowedReasons: body['allowedReasons'] ?? existing.allowedReasons,
      conditionRequirements: body['conditionRequirements'] ?? existing.conditionRequirements,
      allowOpenedProducts:
        body['allowOpenedProducts'] !== undefined
          ? body['allowOpenedProducts']
          : existing.allowOpenedProducts,
      allowPartialReturns:
        body['allowPartialReturns'] !== undefined
          ? body['allowPartialReturns']
          : existing.allowPartialReturns,
      returnShippingPayer: body['returnShippingPayer'] ?? existing.returnShippingPayer,
      refundMethodRules: body['refundMethodRules'] ?? existing.refundMethodRules,
      restoreCouponOnFullPreShipCancel:
        body['restoreCouponOnFullPreShipCancel'] !== undefined
          ? body['restoreCouponOnFullPreShipCancel']
          : existing.restoreCouponOnFullPreShipCancel,
    };

    const input = validateReturnPolicyPayload(mergedBody);
    if (input.isDefault) {
      await ReturnPolicyModel.updateMany(
        { _id: { $ne: existing._id }, isDefault: true },
        { $set: { isDefault: false } },
      ).exec();
    }

    const toObjIds = (ids: readonly string[]) =>
      ids.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id));

    existing.name = input.name;
    existing.isDefault = input.isDefault;
    existing.isActive = input.isActive;
    existing.priority = input.priority;
    existing.returnWindowDays = input.returnWindowDays;
    existing.eligibleCategories = toObjIds(input.eligibleCategoryIds);
    existing.eligibleProducts = toObjIds(input.eligibleProductIds);
    existing.nonReturnableProducts = toObjIds(input.nonReturnableProductIds);
    existing.allowedReasons =
      input.allowedReasons.length > 0 ? [...input.allowedReasons] : [...existing.allowedReasons];
    existing.conditionRequirements = [...input.conditionRequirements];
    existing.allowOpenedProducts = input.allowOpenedProducts;
    existing.allowPartialReturns = input.allowPartialReturns;
    existing.returnShippingPayer = input.returnShippingPayer;
    existing.refundMethodRules = input.refundMethodRules;
    existing.restoreCouponOnFullPreShipCancel = input.restoreCouponOnFullPreShipCancel;
    existing.updatedBy = new mongoose.Types.ObjectId(actor.id);

    await existing.save();

    await recordSecurityAuditEvent(req, {
      eventType: 'return_policy_updated',
      actorUserId: actor.id,
      action: 'admin_update_return_policy',
      targetResource: `return_policy:${existing._id.toString()}`,
      outcome: 'success',
      reason: `Updated return policy "${existing.name}"`,
    });

    return mapReturnPolicyToDto(existing);
  }
}

export const returnPolicyService = new ReturnPolicyService();
