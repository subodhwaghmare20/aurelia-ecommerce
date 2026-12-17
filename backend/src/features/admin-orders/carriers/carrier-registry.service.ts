import { envConfig } from '../../../config/env.config';
import type { CarrierProvider } from './carrier-provider.interface';
import { ManualCarrierProvider } from './manual-carrier.provider';
import { WebhookHmacCarrierProvider } from './webhook-hmac-carrier.provider';

export class CarrierRegistryService {
  private readonly providers = new Map<string, CarrierProvider>();

  constructor() {
    this.register(new ManualCarrierProvider());
    this.register(new WebhookHmacCarrierProvider('delhivery', 'Delhivery'));
    this.register(new WebhookHmacCarrierProvider('shiprocket', 'Shiprocket'));
    this.register(new WebhookHmacCarrierProvider('bluedart', 'Blue Dart'));
    this.register(new WebhookHmacCarrierProvider('custom_carrier', 'Custom Webhook Carrier'));
  }

  public register(provider: CarrierProvider): void {
    this.providers.set(provider.providerCode.toLowerCase(), provider);
  }

  public getProvider(code: string | undefined): CarrierProvider {
    const key = (code || envConfig.shippingDefaultProvider || 'manual').trim().toLowerCase();
    return this.providers.get(key) ?? this.providers.get('manual')!;
  }

  public listProviders(): ReadonlyArray<{
    readonly code: string;
    readonly displayName: string;
    readonly isLiveProvider: boolean;
    readonly configured: boolean;
  }> {
    return Array.from(this.providers.values()).map((p) => ({
      code: p.providerCode,
      displayName: p.displayName,
      isLiveProvider: p.isLiveProvider,
      configured: p.isConfigured(),
    }));
  }
}

export const carrierRegistryService = new CarrierRegistryService();
