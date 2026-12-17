import type { PaginationMeta } from '../../../core/models/catalog.model';
import type { AddressType } from '../../addresses/models/address.models';
import type {
  PaymentProviderName,
  PaymentStatus,
  VerificationStatus,
} from '../../payments/models/payment.models';

export type OrderFulfillmentStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancellation_requested'
  | 'cancelled'
  | 'return_requested'
  | 'returned';

export type OrderRefundState =
  'not_required' | 'pending_review' | 'partially_refunded' | 'refunded' | 'failed';

export interface OrderItemSpecificationSnapshotDto {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly group: string;
}

export interface OrderItemSnapshotDto {
  readonly itemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly productImage: string;
  readonly selectedVariant: Readonly<Record<string, string>>;
  readonly selectedSpecifications: readonly OrderItemSpecificationSnapshotDto[];
  readonly quantity: number;
  readonly originalUnitPricePaise: number;
  readonly originalUnitPrice: number;
  readonly discountPerUnitPaise: number;
  readonly discountPerUnit: number;
  readonly finalUnitPricePaise: number;
  readonly finalUnitPrice: number;
  readonly discountPercentage: number;
  readonly taxRateBps: number;
  readonly taxPercentage: number;
  readonly taxInclusive: boolean;
  readonly taxAmountPaise: number;
  readonly taxAmount: number;
  readonly lineSubtotalPaise: number;
  readonly lineSubtotal: number;
  readonly lineTotalPaise: number;
  readonly lineTotal: number;
}

export interface OrderAddressSnapshotDto {
  readonly fullName: string;
  readonly mobile: string;
  readonly alternateMobile: string | null;
  readonly email: string | null;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly landmark: string | null;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
  readonly addressType: AddressType;
}

export interface OrderPricingBreakdownDto {
  readonly subtotalPaise: number;
  readonly subtotal: number;
  readonly itemDiscountsPaise: number;
  readonly itemDiscounts: number;
  readonly couponDiscountPaise: number;
  readonly couponDiscount: number;
  readonly netMerchandisePaise: number;
  readonly netMerchandise: number;
  readonly shippingChargesPaise: number;
  readonly shippingCharges: number;
  readonly taxAmountPaise: number;
  readonly taxAmount: number;
  readonly taxIncludedInPricesPaise: number;
  readonly exclusiveTaxPaise: number;
  readonly grandTotalPaise: number;
  readonly grandTotal: number;
  readonly currency: string;
}

export interface OrderPaymentSnapshotDto {
  readonly paymentId: string;
  readonly paymentReference: string;
  readonly provider: PaymentProviderName;
  readonly providerOrderId: string;
  readonly providerPaymentId: string | null;
  readonly method: string | null;
  readonly status: PaymentStatus;
  readonly verificationStatus: VerificationStatus;
  readonly paidAt: string | null;
}

export interface OrderShippingSnapshotDto {
  readonly method: 'standard' | 'express';
  readonly name: string;
  readonly estimatedDeliveryWindow: string;
  readonly isEstimateOnly: boolean;
  readonly description: string;
  readonly chargePaise: number;
  readonly charge: number;
}

export interface OrderTrackingInfoDto {
  readonly carrierName: string | null;
  readonly trackingNumber: string | null;
  readonly trackingUrl: string | null;
  readonly estimatedDeliveryAt: string | null;
  readonly isShipmentIntegrated: boolean;
}

export interface OrderCancellationInfoDto {
  readonly eligible: boolean;
  readonly reason: string | null;
  readonly requestedAt: string | null;
  readonly cancelledAt: string | null;
  readonly inventoryRestored: boolean;
  readonly refundStatus: OrderRefundState;
  readonly refundReference: string | null;
}

export interface OrderStatusHistoryEventDto {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly previousStatus: OrderFulfillmentStatus | null;
  readonly newStatus: OrderFulfillmentStatus;
  readonly description: string;
  readonly occurredAt: string;
  readonly actorRole: string;
  readonly eventSource: string;
}

export interface OrderBusinessInvoiceConfigDto {
  readonly documentTitle: string;
  readonly summaryReference: string;
  readonly legalName: string;
  readonly address: string;
  readonly supportEmail: string;
  readonly taxRegistrationId: string | null;
  readonly isFormalTaxInvoice: boolean;
  readonly complianceNotice: string;
}

export interface OrderDto {
  readonly id: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly checkoutSessionId: string;
  readonly checkoutReference: string;
  readonly source: 'web_checkout' | 'api';
  readonly fulfillmentStatus: OrderFulfillmentStatus;
  readonly itemCount: number;
  readonly totalUnits: number;
  readonly items: readonly OrderItemSnapshotDto[];
  readonly shippingAddress: OrderAddressSnapshotDto;
  readonly billingAddress: OrderAddressSnapshotDto;
  readonly shippingOption: OrderShippingSnapshotDto;
  readonly pricing: OrderPricingBreakdownDto;
  readonly payment: OrderPaymentSnapshotDto;
  readonly tracking: OrderTrackingInfoDto;
  readonly cancellation: OrderCancellationInfoDto;
  readonly statusHistory: readonly OrderStatusHistoryEventDto[];
  readonly businessSummary: OrderBusinessInvoiceConfigDto;
  readonly confirmedAt: string | null;
  readonly deliveredAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OrderListItemDto {
  readonly id: string;
  readonly orderNumber: string;
  readonly fulfillmentStatus: OrderFulfillmentStatus;
  readonly paymentStatus: PaymentStatus;
  readonly paymentMethod: string | null;
  readonly itemCount: number;
  readonly totalUnits: number;
  readonly grandTotalPaise: number;
  readonly grandTotal: number;
  readonly currency: string;
  readonly cancellable: boolean;
  readonly previewItems: readonly {
    readonly productName: string;
    readonly productSlug: string;
    readonly productImage: string;
    readonly quantity: number;
    readonly sku: string;
  }[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OrderListResponseData {
  readonly items: readonly OrderListItemDto[];
  readonly pagination: PaginationMeta;
}

export interface OrderListFilterParams {
  readonly page?: number;
  readonly limit?: number;
  readonly status?: OrderFulfillmentStatus | '';
  readonly search?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort?: 'newest' | 'oldest';
}

export interface CustomerShipmentTrackingEventDto {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentNumber: string;
  readonly eventCode: string;
  readonly mappedStatus: string | null;
  readonly description: string;
  readonly location: string | null;
  readonly occurredAt: string;
  readonly eventSource: string;
  readonly isCarrierConfirmed: boolean;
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
  readonly status: string;
  readonly items: readonly {
    readonly orderItemId: string;
    readonly productId: string;
    readonly productName: string;
    readonly sku: string;
    readonly variantId: string | null;
    readonly quantity: number;
  }[];
  readonly packageCount: number;
  readonly shippedAt: string | null;
  readonly estimatedDeliveryAt: string | null;
  readonly deliveredAt: string | null;
  readonly trackingEvents: readonly CustomerShipmentTrackingEventDto[];
}

export interface OrderTrackingResponseData {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly fulfillmentStatus: OrderFulfillmentStatus;
  readonly paymentStatus: PaymentStatus;
  readonly shippingOption: OrderShippingSnapshotDto;
  readonly tracking: OrderTrackingInfoDto;
  readonly history: readonly OrderStatusHistoryEventDto[];
  readonly shipments?: readonly CustomerShipmentDto[];
  readonly fulfillmentProgress?: {
    readonly totalUnits: number;
    readonly shippedUnits: number;
    readonly deliveredUnits: number;
    readonly percentage: number;
  };
  readonly createdAt: string;
  readonly updatedAt: string;
}
