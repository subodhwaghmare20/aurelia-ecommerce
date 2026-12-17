import type { PaginationMeta } from '../../../core/models/catalog.model';

export type SupportTicketCategory =
  | 'order_issue'
  | 'payment_issue'
  | 'delivery_issue'
  | 'damaged_product'
  | 'missing_product'
  | 'product_quality'
  | 'return_request'
  | 'refund_issue'
  | 'account_issue'
  | 'general_question';

export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export type SupportTicketStatus =
  'open' | 'in_progress' | 'waiting_for_customer' | 'waiting_for_admin' | 'resolved' | 'closed';

export interface PrivateAttachmentDto {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly accessUrl: string;
  readonly createdAt: string;
}

export interface SupportTicketMessageDto {
  readonly id: string;
  readonly senderId: string | null;
  readonly senderRole: 'customer' | 'support' | 'admin' | 'system';
  readonly senderName: string;
  readonly message: string;
  readonly attachments: readonly PrivateAttachmentDto[];
  readonly createdAt: string;
}

export interface SupportTicketInternalNoteDto {
  readonly id: string;
  readonly authorId: string | null;
  readonly authorName: string;
  readonly note: string;
  readonly createdAt: string;
}

export interface SupportTicketCustomerDto {
  readonly id: string;
  readonly ticketNumber: string;
  readonly subject: string;
  readonly description: string;
  readonly category: SupportTicketCategory;
  readonly priority: SupportTicketPriority;
  readonly status: SupportTicketStatus;
  readonly relatedOrderId: string | null;
  readonly relatedOrderNumber: string | null;
  readonly assignedAgentName: string | null;
  readonly attachments: readonly PrivateAttachmentDto[];
  readonly messages: readonly SupportTicketMessageDto[];
  readonly resolution: {
    readonly summary: string | null;
    readonly resolvedAt: string | null;
  } | null;
  readonly canReopen: boolean;
  readonly canClose: boolean;
  readonly resolvedAt: string | null;
  readonly closedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SupportTicketAdminDto extends SupportTicketCustomerDto {
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
  };
  readonly assignedAgentId: string | null;
  readonly relatedOrderSummary: {
    readonly id: string;
    readonly orderNumber: string;
    readonly fulfillmentStatus: string;
    readonly grandTotal: number;
    readonly paymentStatus: string;
    readonly createdAt: string;
  } | null;
  readonly internalNotes: readonly SupportTicketInternalNoteDto[];
}

export interface SupportAgentOption {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
}

export interface AdminSupportSummaryDto {
  readonly totalTickets: number;
  readonly openTickets: number;
  readonly awaitingAdminResponse: number;
  readonly highPriorityTickets: number;
  readonly resolvedTickets: number;
}

export type ReturnStatus =
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'pickup_scheduled'
  | 'in_transit'
  | 'received'
  | 'inspection_pending'
  | 'inspection_passed'
  | 'inspection_failed'
  | 'refund_processing'
  | 'refunded'
  | 'completed'
  | 'cancelled';

export type ReturnItemCondition =
  'unopened' | 'opened_unused' | 'defective' | 'damaged' | 'wrong_item' | 'missing_parts';

export type ReturnShippingPayer = 'customer_paid' | 'seller_paid' | 'conditional_seller_on_defect';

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
  readonly requestedResolution: 'refund' | 'replacement_review';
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
  readonly inspection: {
    readonly inspectedBy: string | null;
    readonly inspectedByName: string;
    readonly inspectedAt: string;
    readonly overallResult: 'passed' | 'failed' | 'partial';
    readonly notes: string;
    readonly itemResults: readonly {
      readonly orderItemId: string;
      readonly sku: string;
      readonly quantityReceived: number;
      readonly condition: string;
      readonly passed: boolean;
      readonly restockable: boolean;
      readonly restockQuantity: number;
      readonly notes: string;
    }[];
    readonly evidenceAttachments: readonly PrivateAttachmentDto[];
    readonly inventoryRestocked: boolean;
  } | null;
  readonly internalNotes: readonly {
    readonly id: string;
    readonly authorId: string | null;
    readonly authorName: string;
    readonly note: string;
    readonly createdAt: string;
  }[];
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

export interface CancellationRequestDto {
  readonly id: string;
  readonly cancellationNumber: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly customerName?: string;
  readonly customerEmail?: string;
  readonly cancellationType: 'full' | 'partial';
  readonly items: readonly {
    readonly orderItemId: string;
    readonly productId: string;
    readonly productName: string;
    readonly sku: string;
    readonly variantId: string | null;
    readonly orderedQuantity: number;
    readonly requestedQuantity: number;
    readonly refundableAmountPaise: number;
    readonly refundableAmount: number;
  }[];
  readonly reason: string;
  readonly status: 'pending_review' | 'approved' | 'rejected';
  readonly adminDecision: {
    readonly decision: 'approved' | 'rejected' | null;
    readonly decidedAt: string | null;
    readonly decisionReason: string | null;
  };
  readonly inventoryRestored: boolean;
  readonly refundId: string | null;
  readonly refundReference: string | null;
  readonly refundAmountPaise: number;
  readonly refundAmount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type RefundStatus =
  'requested' | 'pending' | 'processing' | 'succeeded' | 'failed' | 'cancelled';

export interface RefundDto {
  readonly id: string;
  readonly refundReference: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly paymentId: string;
  readonly returnRequestId: string | null;
  readonly cancellationRequestId: string | null;
  readonly customerId: string;
  readonly customerName?: string;
  readonly customerEmail?: string;
  readonly amountPaise: number;
  readonly amount: number;
  readonly currency: string;
  readonly reason: string;
  readonly refundMethod: 'original_payment_method';
  readonly provider: 'razorpay';
  readonly providerRefundId: string | null;
  readonly status: RefundStatus;
  readonly breakdown: {
    readonly merchandisePaise: number;
    readonly taxPaise: number;
    readonly shippingPaise: number;
    readonly deductionPaise: number;
    readonly totalRefundPaise: number;
    readonly couponDispositionNote: string;
  };
  readonly failureReason: string | null;
  readonly retryCount: number;
  readonly initiatedBy: string | null;
  readonly completedAt: string | null;
  readonly failedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminRefundsSummaryDto {
  readonly totalRefunds: number;
  readonly pendingRefunds: number;
  readonly succeededRefunds: number;
  readonly failedRefunds: number;
  readonly totalRefundedAmountPaise: number;
  readonly totalRefundedAmount: number;
}

export interface InAppNotificationDto {
  readonly id: string;
  readonly eventType: string;
  readonly title: string;
  readonly message: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly actionUrl: string | null;
  readonly isRead: boolean;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export type PaginatedListMeta = PaginationMeta;
