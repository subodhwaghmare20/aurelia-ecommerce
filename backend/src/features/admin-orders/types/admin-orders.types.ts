import type { PaginationMeta } from '../../../utils/pagination.util';
import type {
  OrderFulfillmentStatus,
  OrderDto,
  OrderTrackingResponseData,
} from '../../orders/types/order.types';
import type { PaymentStatus } from '../../payments/types/payment.types';
import type { OrderNoteCategory } from '../models/order-internal-note.model';
import type { ShipmentStatus, ShippingCostSource } from '../models/shipment.model';
import type {
  ShipmentTrackingEventCode,
  TrackingEventSource,
} from '../models/shipment-tracking-event.model';

export type AdminOrderSortOption =
  'newest' | 'oldest' | 'highest_value' | 'lowest_value' | 'recently_updated';

export type AdminOrderQueueBucket = 'all' | 'pending' | 'processing' | 'shipped' | 'cancelled';

export interface AdminOrderListQuery {
  readonly search: string;
  readonly queue: AdminOrderQueueBucket;
  readonly status: 'all' | OrderFulfillmentStatus;
  readonly paymentStatus: 'all' | PaymentStatus;
  readonly paymentMethod: string;
  readonly shippingMethod: 'all' | 'standard' | 'express';
  readonly warehouseId: string;
  readonly minTotalPaise: number | null;
  readonly maxTotalPaise: number | null;
  readonly dateFrom: Date | null;
  readonly dateTo: Date | null;
  readonly sort: AdminOrderSortOption;
  readonly page: number;
  readonly limit: number;
}

export interface AdminOrderListItemDto {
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

export interface AdminOrderListResponseDto {
  readonly orders: readonly AdminOrderListItemDto[];
  readonly pagination: PaginationMeta;
  readonly summary: {
    readonly totalOrders: number;
    readonly pendingCount: number;
    readonly processingCount: number;
    readonly shippedCount: number;
    readonly cancelledCount: number;
  };
}

export interface OrderInternalNoteDto {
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

export interface ShipmentItemDto {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly quantity: number;
}

export interface ShipmentTrackingEventDto {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentNumber: string;
  readonly eventCode: ShipmentTrackingEventCode;
  readonly mappedStatus: ShipmentStatus | null;
  readonly description: string;
  readonly location: string | null;
  readonly occurredAt: string;
  readonly eventSource: TrackingEventSource;
  readonly isCarrierConfirmed: boolean;
  readonly externalEventId: string | null;
  readonly actorRole: string;
  readonly createdAt: string;
}

export interface AdminShipmentDto {
  readonly id: string;
  readonly shipmentNumber: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly customerEmail: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly warehouseCode: string;
  readonly carrierCode: string;
  readonly carrierName: string;
  readonly carrierService: string;
  readonly isManualCarrier: boolean;
  readonly providerShipmentId: string | null;
  readonly trackingNumber: string | null;
  readonly trackingUrl: string | null;
  readonly shippingMethod: 'standard' | 'express';
  readonly status: ShipmentStatus;
  readonly items: readonly ShipmentItemDto[];
  readonly totalUnits: number;
  readonly packageCount: number;
  readonly packageWeightGrams: number | null;
  readonly dimensions: {
    readonly lengthCm: number | null;
    readonly widthCm: number | null;
    readonly heightCm: number | null;
  };
  readonly shippingCostPaise: number;
  readonly shippingCost: number;
  readonly shippingCostSource: ShippingCostSource;
  readonly shippingReference: string;
  readonly notes: string;
  readonly label: {
    readonly available: boolean;
    readonly externalUrl: string | null;
    readonly fileName: string | null;
    readonly mimeType: string | null;
  };
  readonly shippedAt: string | null;
  readonly estimatedDeliveryAt: string | null;
  readonly deliveredAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancellationReason: string;
  readonly trackingEvents: readonly ShipmentTrackingEventDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CustomerShipmentDto {
  readonly id: string;
  readonly shipmentNumber: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly carrierName: string;
  readonly carrierService: string;
  readonly isManualCarrier: boolean;
  readonly trackingNumber: string | null;
  readonly trackingUrl: string | null;
  readonly status: ShipmentStatus;
  readonly items: readonly ShipmentItemDto[];
  readonly packageCount: number;
  readonly shippedAt: string | null;
  readonly estimatedDeliveryAt: string | null;
  readonly deliveredAt: string | null;
  readonly trackingEvents: readonly ShipmentTrackingEventDto[];
}

export interface AdminOrderFinancialSummaryDto {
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

export interface OrderShippableItemAllocationDto {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly orderedQuantity: number;
  readonly shippedQuantity: number;
  readonly remainingQuantity: number;
}

export interface AdminOrderDetailDto {
  readonly order: OrderDto;
  readonly customer: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
  };
  readonly financialSummary: AdminOrderFinancialSummaryDto;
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
  readonly shipments: readonly AdminShipmentDto[];
  readonly shippableItems: readonly OrderShippableItemAllocationDto[];
  readonly notesCount: number;
}

export interface CustomerTrackingWithShipmentsDto extends OrderTrackingResponseData {
  readonly shipments: readonly CustomerShipmentDto[];
  readonly fulfillmentProgress: {
    readonly totalUnits: number;
    readonly shippedUnits: number;
    readonly deliveredUnits: number;
    readonly percentage: number;
  };
}
