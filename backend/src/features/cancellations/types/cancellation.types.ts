import type { PaginationMeta } from '../../../utils/pagination.util';

export const CANCELLATION_REQUEST_STATUSES = ['pending_review', 'approved', 'rejected'] as const;
export type CancellationRequestStatus = (typeof CANCELLATION_REQUEST_STATUSES)[number];

export type CancellationType = 'full' | 'partial';

export interface CancellationRequestItemDto {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly orderedQuantity: number;
  readonly requestedQuantity: number;
  readonly refundableAmountPaise: number;
  readonly refundableAmount: number;
}

export interface CancellationRequestDto {
  readonly id: string;
  readonly cancellationNumber: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly customerName?: string;
  readonly customerEmail?: string;
  readonly cancellationType: CancellationType;
  readonly items: readonly CancellationRequestItemDto[];
  readonly reason: string;
  readonly status: CancellationRequestStatus;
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

export interface AdminCancellationsSummaryDto {
  readonly totalRequests: number;
  readonly pendingCount: number;
  readonly approvedCount: number;
  readonly rejectedCount: number;
}

export interface AdminCancellationsListResponseDto {
  readonly cancellations: readonly CancellationRequestDto[];
  readonly pagination: PaginationMeta;
  readonly summary: AdminCancellationsSummaryDto;
}
