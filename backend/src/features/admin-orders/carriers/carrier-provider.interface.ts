import type { ShipmentTrackingEventCode } from '../models/shipment-tracking-event.model';

export interface CarrierServiceabilityResult {
  readonly serviceable: boolean;
  readonly carrierCode: string;
  readonly availableServices: readonly string[];
  readonly isLiveProvider: boolean;
  readonly message: string;
}

export interface CarrierRateQuoteResult {
  readonly carrierCode: string;
  readonly serviceName: string;
  readonly chargePaise: number | null;
  readonly source: 'provider_quote' | 'unavailable';
  readonly message: string;
}

export interface CarrierBookingInput {
  readonly shipmentNumber: string;
  readonly orderNumber: string;
  readonly carrierService: string;
  readonly packageWeightGrams: number | null;
}

export interface CarrierBookingResult {
  readonly bookedWithExternalCarrier: boolean;
  readonly providerShipmentId: string | null;
  readonly trackingNumber: string | null;
  readonly trackingUrl: string | null;
  readonly labelAvailable: boolean;
  readonly labelExternalUrl: string | null;
  readonly estimatedDeliveryAt: Date | null;
}

export interface CarrierParsedWebhookEvent {
  readonly trackingNumber: string;
  readonly externalEventId: string;
  readonly eventCode: ShipmentTrackingEventCode;
  readonly description: string;
  readonly location: string | null;
  readonly occurredAt: Date;
  readonly estimatedDeliveryAt: Date | null;
}

export interface CarrierProvider {
  readonly providerCode: string;
  readonly displayName: string;
  readonly isLiveProvider: boolean;
  isConfigured(): boolean;
  checkServiceability(postalCode: string): Promise<CarrierServiceabilityResult>;
  getRates(input: {
    readonly originPostalCode: string;
    readonly destinationPostalCode: string;
    readonly weightGrams: number;
  }): Promise<readonly CarrierRateQuoteResult[]>;
  createShipment(input: CarrierBookingInput): Promise<CarrierBookingResult>;
  getLabel(
    providerShipmentId: string,
  ): Promise<{ readonly available: boolean; readonly url: string | null }>;
  getTracking(trackingNumber: string): Promise<{
    readonly available: boolean;
    readonly events: readonly CarrierParsedWebhookEvent[];
  }>;
  cancelShipment(
    providerShipmentId: string,
  ): Promise<{ readonly cancelled: boolean; readonly note: string }>;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean;
  parseWebhookPayload(rawBody: Buffer): CarrierParsedWebhookEvent;
}
