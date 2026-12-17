import mongoose from 'mongoose';
import { OrderModel } from '../../orders/models/order.model';
import { REVIEW_POLICY } from '../config/review-rules.config';
import { ReviewRepository } from '../repositories/review.repository';
import type { ReviewEligibilityDto } from '../types/review.types';

export interface VerifiedPurchaseMatch {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderItemId: string;
  readonly sku: string;
  readonly purchasedAt: Date;
}

export class PurchaseEligibilityService {
  constructor(private readonly repository: ReviewRepository = new ReviewRepository()) {}

  public async findDeliveredPurchasesForProduct(
    customerId: string,
    productId: string,
  ): Promise<readonly VerifiedPurchaseMatch[]> {
    if (!mongoose.isValidObjectId(customerId) || !mongoose.isValidObjectId(productId)) {
      return [];
    }

    const productObjectId = new mongoose.Types.ObjectId(productId);
    const orders = await OrderModel.find({
      user: new mongoose.Types.ObjectId(customerId),
      fulfillmentStatus: { $in: [...REVIEW_POLICY.eligibleOrderStatuses] },
      'paymentSnapshot.verificationStatus': 'verified',
      'paymentSnapshot.status': { $in: ['captured', 'partially_refunded'] },
      'items.product': productObjectId,
    })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    const matches: VerifiedPurchaseMatch[] = [];
    for (const order of orders) {
      for (const item of order.items) {
        if (item.product.toString() === productId) {
          matches.push({
            orderId: order._id.toString(),
            orderNumber: order.orderNumber,
            orderItemId: item._id.toString(),
            sku: item.sku,
            purchasedAt: order.createdAt,
          });
        }
      }
    }

    return matches;
  }

  public async checkReviewEligibility(
    customerId: string,
    productId: string,
  ): Promise<ReviewEligibilityDto> {
    const [purchases, existingReviews] = await Promise.all([
      this.findDeliveredPurchasesForProduct(customerId, productId),
      this.repository.findCustomerReviewsForProduct(customerId, productId),
    ]);

    const reviewedOrderItems = new Set(
      existingReviews.map((r) => r.orderItemId).filter((v): v is string => Boolean(v)),
    );

    const remainingPurchases = purchases.filter((p) => !reviewedOrderItems.has(p.orderItemId));

    if (purchases.length === 0) {
      if (!REVIEW_POLICY.requireVerifiedPurchaseForReview) {
        const hasNonPurchaseReview = existingReviews.length > 0;
        return {
          eligible: !hasNonPurchaseReview,
          verifiedPurchaser: false,
          reason: hasNonPurchaseReview
            ? 'You have already submitted a review for this product.'
            : 'Customer reviews are open according to current store policy.',
          eligibleOrderItems: [],
          alreadyReviewedAllPurchases: hasNonPurchaseReview,
        };
      }

      return {
        eligible: false,
        verifiedPurchaser: false,
        reason:
          'Only customers with a delivered purchase of this product may submit a verified review.',
        eligibleOrderItems: [],
        alreadyReviewedAllPurchases: false,
      };
    }

    if (remainingPurchases.length === 0) {
      return {
        eligible: false,
        verifiedPurchaser: true,
        reason: 'You have already submitted a review for each delivered purchase of this product.',
        eligibleOrderItems: [],
        alreadyReviewedAllPurchases: true,
      };
    }

    return {
      eligible: true,
      verifiedPurchaser: true,
      reason: 'Verified delivered purchase confirmed. You may submit a review.',
      eligibleOrderItems: remainingPurchases.map((p) => ({
        orderId: p.orderId,
        orderNumber: p.orderNumber,
        orderItemId: p.orderItemId,
        sku: p.sku,
        purchasedAt: p.purchasedAt.toISOString(),
      })),
      alreadyReviewedAllPurchases: false,
    };
  }
}

export const purchaseEligibilityService = new PurchaseEligibilityService();
