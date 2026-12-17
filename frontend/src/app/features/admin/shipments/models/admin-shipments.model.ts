import type { PaginationMeta } from '../../../../core/models/catalog.model';

export type ShipmentStatus =
  | 'pending'
  | 'ready_to_ship'
  | 'packed'
  | 'shipped'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'delivery_failed'
  | 'returned_to_sender'
  | 'cancelled';

export type ShipmentTrackingEventCode =
  | 'shipment_created'
  | 'pickup_scheduled'
  | 'picked_up'
  | 'in_transit'
  | 'arrived_at_facility'
  | 'out_for_delivery'
  | 'delivery_attempted'
  | 'delivered'
  | 'delivery_failed'
  | 'returned_to_sender'
  | 'cancelled';

export interface ShipmentItemRecord {
  readonly orderItemId: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly variantId: string | null;
  readonly quantity: number;
}

export interface ShipmentTrackingEventRecord {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentNumber: string;
  readonly eventCode: ShipmentTrackingEventCode;
  readonly mappedStatus: ShipmentStatus | null;
  readonly description: string;
  readonly location: string | null;
  readonly occurredAt: string;
  readonly eventSource: 'manual_admin' | 'carrier_webhook' | 'system';
  readonly isCarrierConfirmed: boolean;
  readonly externalEventId: string | null;
  readonly actorRole: string;
  readonly createdAt: string;
}

export interface AdminShipment {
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
  readonly items: readonly ShipmentItemRecord[];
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
  readonly shippingCostSource: 'configured_rate' | 'manual_entry' | 'provider_quote';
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
  readonly trackingEvents: readonly ShipmentTrackingEventRecord[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CarrierProviderSummary {
  readonly code: string;
  readonly displayName: string;
  readonly isLiveProvider: boolean;
  readonly configured: boolean;
}

export interface AdminShipmentListResponse {
  readonly shipments: readonly AdminShipment[];
  readonly pagination: PaginationMeta;
}
