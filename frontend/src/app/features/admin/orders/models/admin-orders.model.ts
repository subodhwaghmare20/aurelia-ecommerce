import type { PaginationMeta } from '../../../../core/models/catalog.model';
import type { OrderDto, OrderFulfillmentStatus } from '../../../orders/models/order.model';
import type { PaymentStatus } from '../../../payments/models/payment.models';
import type { AdminShipment } from '../../shipments/models/admin-shipments.model';

export type AdminOrderQueueBucket = 'all' | 'pending' | 'processing' | 'shipped' | 'cancelled';

export type AdminOrderSortOption =
  'newest' | 'oldest' | 'highest_value' | 'lowest_value' | 'recently_updated';

export type OrderNoteCategory =
  'general' | 'processing' | 'packing' | 'customer_communication' | 'exception';

export interface AdminOrderListItem {
  readonly id: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly customerEmail: string;
  readonly customerPhone: string | null;
  readonly itemCount: number;
  readonly totalUnits: number;
  readonly grandTotalPaise: number;
  readonly grandTotal: number;
  readonly currency: string;
  readonly paymentMethod: string | null;
  readonly paymentStatus: PaymentStatus;
  readonly fulfillmentStatus: OrderFulfillmentStatus;
  readonly shippingMethod: 'standard' | 'express';
  readonly warehouseId: string | null;
  readonly warehouseName: string | null;
  readonly warehouseCode: string | null;
  readonly assignedToId: string | null;
  readonly assignedToName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminOrderSummary {
  readonly totalOrders: number;
  readonly pendingCount: number;
  readonly processingCount: number;
  readonly shippedCount: number;
  readonly cancelledCount: number;
}

export interface AdminOrderListResponse {
  readonly orders: readonly AdminOrderListItem[];
  readonly pagination: PaginationMeta;
  readonly summary: AdminOrderSummary;
}

export interface AdminOrderFinancialSummary {
  readonly subtotal: number;
  readonly itemDiscounts: number;
  readonly couponDiscount: number;
  readonly shippingCharges: number;
  readonly taxAmount: number;
  readonly grandTotal: number;
  readonly amountPaid: number;
  readonly amountRefunded: number;
  readonly outstandingAmount: number;
  readonly currency: string;
}

export interface OrderShippableItemAllocation {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly orderedQuantity: number;
  readonly shippedQuantity: number;
  readonly remainingQuantity: number;
}

export interface AdminOrderDetail {
  readonly order: OrderDto;
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
  };
  readonly financialSummary: AdminOrderFinancialSummary;
  readonly assignment: {
    readonly assignedToId: string | null;
    readonly assignedToName: string | null;
    readonly assignedAt: string | null;
  };
  readonly warehouse: {
    readonly id: string | null;
    readonly name: string | null;
    readonly code: string | null;
  };
  readonly allowedNextStatuses: readonly OrderFulfillmentStatus[];
  readonly shipments: readonly AdminShipment[];
  readonly shippableItems: readonly OrderShippableItemAllocation[];
  readonly notesCount: number;
}

export interface OrderInternalNote {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly category: OrderNoteCategory;
  readonly content: string;
  readonly createdById: string;
  readonly createdByName: string;
  readonly createdByRole: string;
  readonly createdAt: string;
}

export interface AdminOrderManagerOption {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly roles: readonly string[];
}
