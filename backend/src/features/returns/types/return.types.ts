import type { PaginationMeta } from '../../../utils/pagination.util';
import type { PrivateAttachmentDto } from '../../support/types/support.types';

export const RETURN_STATUSES = [
  'requested',
  'under_review',
  'approved',
  'rejected',
  'pickup_scheduled',
  'in_transit',
  'received',
  'inspection_pending',
  'inspection_passed',
  'inspection_failed',
  'refund_processing',
  'refunded',
  'completed',
  'cancelled',
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_ACTIVE_QUOTA_STATUSES: readonly ReturnStatus[] = [
  'requested',
  'under_review',
  'approved',
  'pickup_scheduled',
  'in_transit',
  'received',
  'inspection_pending',
  'inspection_passed',
  'refund_processing',
  'refunded',
  'completed',
];

export const RETURN_STATUS_TRANSITIONS: Readonly<Record<ReturnStatus, readonly ReturnStatus[]>> = {
  requested: ['under_review', 'approved', 'rejected', 'cancelled'],
  under_review: ['approved', 'rejected', 'cancelled'],
  approved: ['pickup_scheduled', 'in_transit', 'received', 'refund_processing', 'cancelled'],
  rejected: [],
  pickup_scheduled: ['in_transit', 'received', 'cancelled'],
  in_transit: ['received'],
  received: ['inspection_pending', 'inspection_passed', 'inspection_failed'],
  inspection_pending: ['inspection_passed', 'inspection_failed'],
  inspection_passed: ['refund_processing', 'completed'],
  inspection_failed: ['completed'],
  refund_processing: ['refunded', 'completed'],
  refunded: ['completed'],
  completed: [],
  cancelled: [],
};

export function canTransitionReturnStatus(from: ReturnStatus, to: ReturnStatus): boolean {
  if (from === to) {
    return false;
  }
  return RETURN_STATUS_TRANSITIONS[from].includes(to);
}

export const RETURN_ITEM_CONDITIONS = [
  'unopened',
  'opened_unused',
  'defective',
  'damaged',
  'wrong_item',
  'missing_parts',
] as const;
export type ReturnItemCondition = (typeof RETURN_ITEM_CONDITIONS)[number];

export type ReturnShippingPayer = 'customer_paid' | 'seller_paid' | 'conditional_seller_on_defect';

export const RETURN_REQUESTED_RESOLUTIONS = ['refund', 'replacement_review'] as const;
export type ReturnRequestedResolution = (typeof RETURN_REQUESTED_RESOLUTIONS)[number];

export interface ReturnReasonOptionDto {
  readonly code: string;
  readonly label: string;
  readonly requiresEvidence: boolean;
  readonly sellerPaidShippingEligible: boolean;
}

export interface ReturnPolicySnapshotDto {
  readonly policyId: string | null;
  readonly policyName: string;
  readonly returnWindowDays: number;
  readonly allowOpenedProducts: boolean;
  readonly allowPartialReturns: boolean;
  readonly returnShippingPayer: ReturnShippingPayer;
  readonly conditionRequirements: readonly string[];
  readonly refundMethodRules: {
    readonly allowOriginalPaymentRefund: boolean;
    readonly shippingRefundableOnSellerPaid: boolean;
    readonly restockingFeePercentage: number;
  };
  readonly restoreCouponOnFullPreShipCancel: boolean;
  readonly capturedAt: string;
}

export interface ReturnPolicyDto {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly priority: number;
  readonly returnWindowDays: number;
  readonly eligibleCategoryIds: readonly string[];
  readonly eligibleProductIds: readonly string[];
  readonly nonReturnableProductIds: readonly string[];
  readonly allowedReasons: readonly ReturnReasonOptionDto[];
  readonly conditionRequirements: readonly string[];
  readonly allowOpenedProducts: boolean;
  readonly allowPartialReturns: boolean;
  readonly returnShippingPayer: ReturnShippingPayer;
  readonly refundMethodRules: {
    readonly allowOriginalPaymentRefund: boolean;
    readonly shippingRefundableOnSellerPaid: boolean;
    readonly restockingFeePercentage: number;
  };
  readonly restoreCouponOnFullPreShipCancel: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReturnItemSnapshotDto {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly productImage: string;
  readonly selectedVariant: Readonly<Record<string, string>>;
  readonly orderedQuantity: number;
  readonly requestedQuantity: number;
  readonly refundableAmountPaise: number;
  readonly refundableAmount: number;
}

export interface ReturnStatusHistoryEventDto {
  readonly previousStatus: ReturnStatus | null;
  readonly newStatus: ReturnStatus;
  readonly changedBy: string | null;
  readonly changedByRole: string;
  readonly reason: string;
  readonly note: string | null;
  readonly occurredAt: string;
}

export interface ReturnInspectionItemResultDto {
  readonly orderItemId: string;
  readonly sku: string;
  readonly quantityReceived: number;
  readonly condition: string;
  readonly passed: boolean;
  readonly restockable: boolean;
  readonly restockQuantity: number;
  readonly notes: string;
}

export interface ReturnInspectionDto {
  readonly inspectedBy: string | null;
  readonly inspectedByName: string;
  readonly inspectedAt: string;
  readonly overallResult: 'passed' | 'failed' | 'partial';
  readonly notes: string;
  readonly itemResults: readonly ReturnInspectionItemResultDto[];
  readonly evidenceAttachments: readonly PrivateAttachmentDto[];
  readonly inventoryRestocked: boolean;
}

export interface ReturnInternalNoteDto {
  readonly id: string;
  readonly authorId: string | null;
  readonly authorName: string;
  readonly note: string;
  readonly createdAt: string;
}

export interface ReturnRequestCustomerDto {
  readonly id: string;
  readonly returnNumber: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly status: ReturnStatus;
  readonly reasonCode: string;
  readonly reasonLabel: string;
  readonly detailedExplanation: string;
  readonly productCondition: ReturnItemCondition;
  readonly requestedResolution: ReturnRequestedResolution;
  readonly items: readonly ReturnItemSnapshotDto[];
  readonly evidenceAttachments: readonly PrivateAttachmentDto[];
  readonly policySnapshot: ReturnPolicySnapshotDto;
  readonly estimatedRefundPaise: number;
  readonly estimatedRefundAmount: number;
  readonly adminDecision: {
    readonly decision: 'approved' | 'rejected' | null;
    readonly decidedAt: string | null;
    readonly rejectionReason: string | null;
    readonly notes: string | null;
  };
  readonly pickupDetails: {
    readonly carrierName: string | null;
    readonly trackingNumber: string | null;
    readonly scheduledAt: string | null;
    readonly note: string | null;
  } | null;
  readonly inspectionSummary: {
    readonly overallResult: 'passed' | 'failed' | 'partial';
    readonly inspectedAt: string;
    readonly notes: string;
  } | null;
  readonly refundId: string | null;
  readonly refundReference: string | null;
  readonly statusHistory: readonly ReturnStatusHistoryEventDto[];
  readonly canCancel: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReturnRequestAdminDto extends ReturnRequestCustomerDto {
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
  };
  readonly inspection: ReturnInspectionDto | null;
  readonly internalNotes: readonly ReturnInternalNoteDto[];
}

export interface ReturnEligibilityItemDto {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly productImage: string;
  readonly orderedQuantity: number;
  readonly alreadyRequestedOrReturnedQuantity: number;
  readonly remainingEligibleQuantity: number;
  readonly eligible: boolean;
  readonly ineligibilityReason: string | null;
  readonly estimatedRefundPerUnitPaise: number;
  readonly estimatedRefundPerUnit: number;
  readonly applicablePolicy: ReturnPolicySnapshotDto;
}

export interface OrderReturnEligibilityDto {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderDeliveredAt: string | null;
  readonly eligible: boolean;
  readonly blockingReason: string | null;
  readonly policy: ReturnPolicySnapshotDto;
  readonly allowedReasons: readonly ReturnReasonOptionDto[];
  readonly items: readonly ReturnEligibilityItemDto[];
}

export interface AdminReturnsSummaryDto {
  readonly totalReturns: number;
  readonly requestedCount: number;
  readonly underReviewCount: number;
  readonly approvedCount: number;
  readonly awaitingReceiptCount: number;
  readonly inspectionPendingCount: number;
  readonly refundProcessingCount: number;
  readonly completedCount: number;
}

export interface AdminReturnsListResponseDto {
  readonly returns: readonly ReturnRequestAdminDto[];
  readonly pagination: PaginationMeta;
  readonly summary: AdminReturnsSummaryDto;
}

export interface CustomerReturnsListResponseDto {
  readonly returns: readonly ReturnRequestCustomerDto[];
  readonly pagination: PaginationMeta;
}
