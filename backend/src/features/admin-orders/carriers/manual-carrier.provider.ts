import type {
  CarrierBookingInput,
  CarrierBookingResult,
  CarrierParsedWebhookEvent,
  CarrierProvider,
  CarrierRateQuoteResult,
  CarrierServiceabilityResult,
} from './carrier-provider.interface';

export class ManualCarrierProvider implements CarrierProvider {
  public readonly providerCode = 'manual';
  public readonly displayName = 'Manual Carrier Fulfillment';
  public readonly isLiveProvider = false;

  public isConfigured(): boolean {
    return true;
  }

  public checkServiceability(_postalCode: string): Promise<CarrierServiceabilityResult> {
    return Promise.resolve({
      serviceable: true,
      carrierCode: this.providerCode,
      availableServices: ['Standard Surface', 'Express Air', 'Self-Dispatch Courier'],
      isLiveProvider: false,
      message: 'Manual carrier mode active. No external carrier API configured.',
    });
  }

  public getRates(): Promise<readonly CarrierRateQuoteResult[]> {
    return Promise.resolve([
      {
        carrierCode: this.providerCode,
        serviceName: 'Manual Operational Rate',
        chargePaise: null,
        source: 'unavailable',
        message: 'Live carrier rate lookup requires an external carrier integration.',
      },
    ]);
  }

  public createShipment(_input: CarrierBookingInput): Promise<CarrierBookingResult> {
    return Promise.resolve({
      bookedWithExternalCarrier: false,
      providerShipmentId: null,
      trackingNumber: null,
      trackingUrl: null,
      labelAvailable: false,
      labelExternalUrl: null,
      estimatedDeliveryAt: null,
    });
  }

  public getLabel(): Promise<{ readonly available: boolean; readonly url: string | null }> {
    return Promise.resolve({ available: false, url: null });
  }

  public getTracking(): Promise<{
    readonly available: boolean;
    readonly events: readonly CarrierParsedWebhookEvent[];
  }> {
    return Promise.resolve({ available: false, events: [] });
  }

  public cancelShipment(): Promise<{ readonly cancelled: boolean; readonly note: string }> {
    return Promise.resolve({
      cancelled: true,
      note: 'Manual shipment cancelled internally without calling an external carrier API.',
    });
  }

  public verifyWebhookSignature(): boolean {
    return false;
  }

  public parseWebhookPayload(): CarrierParsedWebhookEvent {
    throw new Error('Manual carrier provider does not accept external carrier webhooks.');
  }
}
