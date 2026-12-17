import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type { ICancellationRequestDocument } from '../../cancellations/models/cancellation-request.model';
import { OrderModel, type IOrderDocument } from '../../orders/models/order.model';
import { PaymentModel, type IPaymentDocument } from '../../payments/models/payment.model';
import type { IReturnRequestDocument } from '../../returns/models/return-request.model';
import {
  computeOrderItemNetPaidPaise,
  computeProportionalRefundForItemUnits,
} from '../../returns/services/return-eligibility.service';
import { RefundModel } from '../models/refund.model';
import { REFUND_ACTIVE_RESERVATION_STATUSES, type RefundBreakdownDto } from '../types/refund.types';

export interface RefundBalanceCalculationResult {
  readonly order: IOrderDocument;
  readonly payment: IPaymentDocument;
  readonly capturedAmountPaise: number;
  readonly alreadyReservedOrRefundedPaise: number;
  readonly remainingRefundableBalancePaise: number;
  readonly recommendedAmountPaise: number;
  readonly breakdown: RefundBreakdownDto;
}

export class RefundCalculationService {
  public async calculateForOrder(input: {
    readonly orderId: string;
    readonly returnRequest?: IReturnRequestDocument | null;
    readonly cancellationRequest?: ICancellationRequestDocument | null;
    readonly overrideAmountPaise?: number | null;
  }): Promise<RefundBalanceCalculationResult> {
    const order = await OrderModel.findById(input.orderId).exec();
    if (!order) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Order not found');
    }

    const payment = await PaymentModel.findById(order.payment).exec();
    if (!payment) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Payment record for this order was not found');
    }
    if (
      payment.status !== 'captured' &&
      payment.status !== 'partially_refunded' &&
      payment.status !== 'refunded'
    ) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Cannot initiate refund because payment is in "${payment.status}" state.`,
      );
    }

    const existingRefunds = await RefundModel.find({
      order: order._id,
      status: { $in: [...REFUND_ACTIVE_RESERVATION_STATUSES] },
    })
      .select('amountPaise status')
      .lean();

    const activeTrackedSum = existingRefunds.reduce((sum, r) => sum + r.amountPaise, 0);
    const alreadyReservedOrRefundedPaise = Math.max(
      activeTrackedSum,
      payment.refundedAmountMinor ?? 0,
    );
    const remainingRefundableBalancePaise = Math.max(
      0,
      payment.amountMinor - alreadyReservedOrRefundedPaise,
    );

    if (remainingRefundableBalancePaise <= 0) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'No refundable balance remains on this order payment.',
      );
    }

    let merchandisePaise: number;
    let taxPaise = 0;
    let shippingPaise = 0;
    let deductionPaise = 0;
    let recommendedAmountPaise: number;
    let couponDispositionNote =
      'Original order discount and coupon snapshots applied proportionally; confirmed coupon usage retained.';

    if (input.returnRequest) {
      const ret = input.returnRequest;
      let computedItemsTotal = 0;
      let computedTaxIncludedOrExclusive = 0;

      for (const rItem of ret.items) {
        const orderItem = order.items.find(
          (oi) => oi._id.toString() === rItem.orderItemId.toString(),
        );
        if (!orderItem) continue;

        let targetQty = rItem.requestedQuantity;
        if (ret.inspection?.itemResults?.length) {
          const inspRow = ret.inspection.itemResults.find(
            (ir) => ir.orderItemId.toString() === rItem.orderItemId.toString(),
          );
          if (inspRow) {
            targetQty = inspRow.passed ? inspRow.quantityReceived : 0;
          }
        }

        if (targetQty <= 0) continue;

        const lineNet = computeOrderItemNetPaidPaise(order, rItem.orderItemId.toString());
        const itemSlice = computeProportionalRefundForItemUnits({
          lineNetPaidPaise: lineNet,
          orderedQuantity: rItem.orderedQuantity,
          alreadyClaimedQuantity: 0,
          targetQuantity: targetQty,
          restockingFeePercentage: 0,
        });

        const restockingPct = ret.policySnapshot?.refundMethodRules?.restockingFeePercentage ?? 0;
        const deduction = restockingPct > 0 ? Math.round((itemSlice * restockingPct) / 100) : 0;
        deductionPaise += deduction;
        computedItemsTotal += Math.max(0, itemSlice - deduction);

        const orderItemTaxShare = Math.round(
          (orderItem.taxAmountPaise * targetQty) / orderItem.quantity,
        );
        computedTaxIncludedOrExclusive += orderItemTaxShare;
      }

      // Shipping refund only if policy dictates seller-paid shipping AND full return of order
      const policy = ret.policySnapshot;
      const isSellerPaid =
        policy?.returnShippingPayer === 'seller_paid' ||
        (policy?.returnShippingPayer === 'conditional_seller_on_defect' &&
          ['defective', 'damaged', 'wrong_item'].includes(ret.productCondition));
      const allOrderUnitsCovered =
        ret.items.reduce((s, i) => s + i.requestedQuantity, 0) >=
        order.items.reduce((s, i) => s + i.quantity, 0);

      if (
        isSellerPaid &&
        policy?.refundMethodRules?.shippingRefundableOnSellerPaid &&
        allOrderUnitsCovered
      ) {
        shippingPaise = order.pricing.shippingChargesPaise ?? 0;
      }

      taxPaise = computedTaxIncludedOrExclusive;
      merchandisePaise = Math.max(
        0,
        computedItemsTotal - (order.items[0]?.taxInclusive ? 0 : taxPaise),
      );
      recommendedAmountPaise = Math.min(
        remainingRefundableBalancePaise,
        Math.max(0, computedItemsTotal + shippingPaise),
      );
      couponDispositionNote =
        'Prorated using original order coupon & automatic campaign snapshot allocations; coupon quota not reactivated on post-delivery returns.';
    } else if (input.cancellationRequest) {
      const can = input.cancellationRequest;
      if (can.cancellationType === 'full') {
        recommendedAmountPaise = remainingRefundableBalancePaise;
        merchandisePaise = Math.max(
          0,
          recommendedAmountPaise - (order.pricing.shippingChargesPaise ?? 0),
        );
        shippingPaise = Math.min(order.pricing.shippingChargesPaise ?? 0, recommendedAmountPaise);
        taxPaise = order.pricing.taxAmountPaise ?? 0;
        couponDispositionNote =
          'Full pre-shipment cancellation evaluated using original order snapshots and coupon policy.';
      } else {
        const itemsSlice = can.items.reduce((sum, i) => sum + i.refundableAmountPaise, 0);
        recommendedAmountPaise = Math.min(remainingRefundableBalancePaise, itemsSlice);
        merchandisePaise = recommendedAmountPaise;
        shippingPaise = 0;
        taxPaise = 0;
        couponDispositionNote =
          'Partial cancellation prorated using original order item discount/coupon allocations; coupon usage retained.';
      }
    } else {
      // Direct admin refund without linked return/cancellation
      merchandisePaise = remainingRefundableBalancePaise;
      recommendedAmountPaise = remainingRefundableBalancePaise;
    }

    const finalAmountPaise =
      input.overrideAmountPaise !== undefined && input.overrideAmountPaise !== null
        ? input.overrideAmountPaise
        : recommendedAmountPaise;

    if (!Number.isInteger(finalAmountPaise) || finalAmountPaise <= 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Calculated refund amount must be greater than zero paise.',
      );
    }

    if (finalAmountPaise > remainingRefundableBalancePaise) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Requested refund (${finalAmountPaise} paise) exceeds remaining refundable balance (${remainingRefundableBalancePaise} paise).`,
      );
    }

    return {
      order,
      payment,
      capturedAmountPaise: payment.amountMinor,
      alreadyReservedOrRefundedPaise,
      remainingRefundableBalancePaise,
      recommendedAmountPaise,
      breakdown: {
        merchandisePaise,
        taxPaise,
        shippingPaise,
        deductionPaise,
        totalRefundPaise: finalAmountPaise,
        couponDispositionNote,
      },
    };
  }
}

export const refundCalculationService = new RefundCalculationService();
