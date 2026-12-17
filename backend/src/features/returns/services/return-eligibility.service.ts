import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { ApiError } from '../../../utils/api-error.util';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import { ShipmentModel } from '../../admin-orders/models/shipment.model';
import { OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import { buildReturnPolicySnapshot } from '../models/return-policy.model';
import { ReturnRequestModel } from '../models/return-request.model';
import {
  RETURN_ACTIVE_QUOTA_STATUSES,
  type OrderReturnEligibilityDto,
  type ReturnEligibilityItemDto,
} from '../types/return.types';
import { returnPolicyService } from './return-policy.service';

export function computeOrderItemNetPaidPaise(order: IOrderDocument, orderItemId: string): number {
  const item = order.items.find((i) => i._id.toString() === orderItemId);
  if (!item) {
    return 0;
  }
  const alloc = (order.itemDiscountAllocations ?? []).find((a) => {
    if (a.productId !== item.product.toString()) {
      return false;
    }
    const allocVar = a.variantId ? a.variantId.trim().toUpperCase() : null;
    const itemVar = item.variantId ? item.variantId.trim().toUpperCase() : null;
    return allocVar === itemVar;
  });

  if (alloc) {
    return item.taxInclusive
      ? alloc.finalMerchandisePaise
      : alloc.finalMerchandisePaise + alloc.effectiveTaxPaise;
  }
  return item.lineTotalPaise;
}

export function computeProportionalRefundForItemUnits(input: {
  readonly lineNetPaidPaise: number;
  readonly orderedQuantity: number;
  readonly alreadyClaimedQuantity: number;
  readonly targetQuantity: number;
  readonly restockingFeePercentage: number;
}): number {
  if (input.orderedQuantity <= 0 || input.targetQuantity <= 0 || input.lineNetPaidPaise <= 0) {
    return 0;
  }
  const priorCumulative = Math.floor(
    (input.lineNetPaidPaise * input.alreadyClaimedQuantity) / input.orderedQuantity,
  );
  const newCumulative = Math.floor(
    (input.lineNetPaidPaise * (input.alreadyClaimedQuantity + input.targetQuantity)) /
      input.orderedQuantity,
  );
  const grossUnitSlice = Math.max(0, newCumulative - priorCumulative);
  if (input.restockingFeePercentage > 0) {
    const fee = Math.round((grossUnitSlice * input.restockingFeePercentage) / 100);
    return Math.max(0, grossUnitSlice - fee);
  }
  return grossUnitSlice;
}

export class ReturnEligibilityService {
  public async resolveOrderDeliveredAt(order: IOrderDocument): Promise<Date | null> {
    if (order.deliveredAt) {
      return order.deliveredAt;
    }
    const deliveredShipment = await ShipmentModel.findOne({
      order: order._id,
      status: 'delivered',
      deliveredAt: { $ne: null },
    })
      .sort({ deliveredAt: -1 })
      .select('deliveredAt')
      .lean();
    return deliveredShipment?.deliveredAt ?? null;
  }

  public async evaluateOrderEligibility(
    customerId: string,
    orderIdentifier: string,
  ): Promise<OrderReturnEligibilityDto> {
    const trimmed = orderIdentifier.trim();
    const filter = mongoose.isValidObjectId(trimmed)
      ? { _id: new mongoose.Types.ObjectId(trimmed), user: new mongoose.Types.ObjectId(customerId) }
      : {
          orderNumber: trimmed.toUpperCase(),
          user: new mongoose.Types.ObjectId(customerId),
        };

    const order = await OrderModel.findOne(filter).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found for your account');
    }

    const [policies, productDocs, existingReturns, deliveredAt] = await Promise.all([
      returnPolicyService.getActivePolicies(),
      ProductModel.find({
        _id: { $in: order.items.map((i) => i.product) },
      })
        .select('category')
        .lean(),
      ReturnRequestModel.find({
        order: order._id,
        status: { $in: [...RETURN_ACTIVE_QUOTA_STATUSES] },
      })
        .select('items')
        .lean(),
      this.resolveOrderDeliveredAt(order),
    ]);

    const categoryByProduct = new Map<string, string | null>();
    for (const p of productDocs) {
      categoryByProduct.set(p._id.toString(), p.category ? p.category.toString() : null);
    }

    const claimedQtyByOrderItem = new Map<string, number>();
    for (const ret of existingReturns) {
      for (const rItem of ret.items ?? []) {
        const key = rItem.orderItemId.toString();
        claimedQtyByOrderItem.set(
          key,
          (claimedQtyByOrderItem.get(key) ?? 0) + rItem.requestedQuantity,
        );
      }
    }

    const defaultPolicy =
      policies.find((p) => p.isDefault) ??
      policies[0] ??
      (await returnPolicyService.ensureDefaultPolicyDocument());
    const orderPolicySnapshot = buildReturnPolicySnapshot(defaultPolicy);

    let orderBlockingReason: string | null = null;
    if (order.fulfillmentStatus !== 'delivered' && order.fulfillmentStatus !== 'return_requested') {
      orderBlockingReason = `Returns can only be requested after delivery (current order status: "${order.fulfillmentStatus}").`;
    } else if (!deliveredAt) {
      orderBlockingReason = 'Delivery completion date is unavailable for return verification.';
    }

    const nowMs = Date.now();
    const itemEvaluations: ReturnEligibilityItemDto[] = order.items.map((item) => {
      const orderItemId = item._id.toString();
      const productId = item.product.toString();
      const categoryId = categoryByProduct.get(productId) ?? null;
      const policy =
        returnPolicyService.resolvePolicyFromList(policies, productId, categoryId) ?? defaultPolicy;
      const itemSnapshot = buildReturnPolicySnapshot(policy);

      const claimed = claimedQtyByOrderItem.get(orderItemId) ?? 0;
      const remaining = Math.max(0, item.quantity - claimed);

      let ineligibilityReason: string | null = orderBlockingReason;

      if (
        !ineligibilityReason &&
        policy.nonReturnableProducts.some((id) => id.toString() === productId)
      ) {
        ineligibilityReason =
          'This product is marked non-returnable under the store return policy.';
      }
      if (
        !ineligibilityReason &&
        policy.eligibleProducts.length > 0 &&
        !policy.eligibleProducts.some((id) => id.toString() === productId)
      ) {
        ineligibilityReason = 'This product is not included in the applicable return policy.';
      }
      if (!ineligibilityReason && deliveredAt) {
        const deadlineMs = deliveredAt.getTime() + policy.returnWindowDays * 24 * 60 * 60 * 1000;
        if (nowMs > deadlineMs) {
          ineligibilityReason = `Return window of ${policy.returnWindowDays} day(s) from delivery has expired.`;
        }
      }
      if (!ineligibilityReason && remaining <= 0) {
        ineligibilityReason =
          'All delivered units of this item have already been returned or are in an active return request.';
      }

      const lineNetPaidPaise = computeOrderItemNetPaidPaise(order, orderItemId);
      const perUnitEstimate = computeProportionalRefundForItemUnits({
        lineNetPaidPaise,
        orderedQuantity: item.quantity,
        alreadyClaimedQuantity: claimed,
        targetQuantity: 1,
        restockingFeePercentage: itemSnapshot.refundMethodRules.restockingFeePercentage,
      });

      return {
        orderItemId,
        productId,
        productName: item.productName,
        sku: item.sku,
        variantId: item.variantId ?? null,
        productImage: item.productImage ?? '',
        orderedQuantity: item.quantity,
        alreadyRequestedOrReturnedQuantity: claimed,
        remainingEligibleQuantity: remaining,
        eligible: ineligibilityReason === null,
        ineligibilityReason,
        estimatedRefundPerUnitPaise: perUnitEstimate,
        estimatedRefundPerUnit: paiseToRupees(perUnitEstimate),
        applicablePolicy: itemSnapshot,
      };
    });

    const anyItemEligible = itemEvaluations.some((i) => i.eligible);
    if (!orderBlockingReason && !anyItemEligible) {
      orderBlockingReason =
        itemEvaluations.find((i) => i.ineligibilityReason)?.ineligibilityReason ??
        'No items in this order remain eligible for return.';
    }

    return {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      orderDeliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
      eligible: anyItemEligible && orderBlockingReason === null,
      blockingReason: orderBlockingReason,
      policy: orderPolicySnapshot,
      allowedReasons: defaultPolicy.allowedReasons ?? [],
      items: itemEvaluations,
    };
  }
}

export const returnEligibilityService = new ReturnEligibilityService();
