import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import type { ShipmentTrackingEventCode } from '../models/shipment-tracking-event.model';
import type {
  CarrierBookingInput,
  CarrierBookingResult,
  CarrierParsedWebhookEvent,
  CarrierProvider,
  CarrierRateQuoteResult,
  CarrierServiceabilityResult,
} from './carrier-provider.interface';

const ALLOWED_EVENT_CODES: ReadonlySet<string> = new Set([
  'shipment_created',
  'pickup_scheduled',
  'picked_up',
  'in_transit',
  'arrived_at_facility',
  'out_for_delivery',
  'delivery_attempted',
  'delivered',
  'delivery_failed',
  'returned_to_sender',
  'cancelled',
]);

/**
 * Signed HMAC-SHA256 webhook provider adapter used when an external carrier webhook secret is configured
 * in backend environment variables (e.g. SHIPPING_WEBHOOK_SECRET).
 */
export class WebhookHmacCarrierProvider implements CarrierProvider {
  public readonly isLiveProvider = true;

  constructor(
    public readonly providerCode: string,
    public readonly displayName: string,
  ) {}

  public isConfigured(): boolean {
    return envConfig.shippingWebhookSecret.length > 0;
  }

  public checkServiceability(): Promise<CarrierServiceabilityResult> {
    return Promise.resolve({
      serviceable: this.isConfigured(),
      carrierCode: this.providerCode,
      availableServices: ['Standard', 'Express'],
      isLiveProvider: this.isConfigured(),
      message: this.isConfigured()
        ? 'Webhook-integrated carrier provider configured.'
        : 'External carrier credentials not configured.',
    });
  }

  public getRates(): Promise<readonly CarrierRateQuoteResult[]> {
    return Promise.resolve([
      {
        carrierCode: this.providerCode,
        serviceName: 'Carrier Contract Rate',
        chargePaise: null,
        source: 'unavailable',
        message: 'Configure live API keys to fetch dynamic carrier quotes.',
      },
    ]);
  }

  public createShipment(_input: CarrierBookingInput): Promise<CarrierBookingResult> {
    return Promise.reject(
      new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `External booking for "${this.providerCode}" requires live carrier API credentials.`,
      ),
    );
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
      note: `Recorded cancellation intent for ${this.providerCode}. Confirm cancellation in carrier portal if booked externally.`,
    });
  }

  public verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    const secret = envConfig.shippingWebhookSecret;
    if (!secret || !signatureHeader) {
      return false;
    }
    const normalizedSig = signatureHeader.trim().replace(/^sha256=/i, '');
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    const a = Buffer.from(normalizedSig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  }

  public parseWebhookPayload(rawBody: Buffer): CarrierParsedWebhookEvent {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid webhook JSON payload.');
    }

    const trackingNumber =
      typeof parsed['trackingNumber'] === 'string' ? parsed['trackingNumber'].trim() : '';
    const externalEventId = typeof parsed['eventId'] === 'string' ? parsed['eventId'].trim() : '';
    const rawCode =
      typeof parsed['eventCode'] === 'string' ? parsed['eventCode'].trim().toLowerCase() : '';
    const description =
      typeof parsed['description'] === 'string' ? parsed['description'].trim() : '';
    const location =
      typeof parsed['location'] === 'string' && parsed['location'].trim()
        ? parsed['location'].trim()
        : null;

    if (!trackingNumber || !externalEventId || !ALLOWED_EVENT_CODES.has(rawCode) || !description) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Webhook payload requires trackingNumber, eventId, valid eventCode, and description.',
      );
    }

    const occurredAt =
      typeof parsed['occurredAt'] === 'string' && !Number.isNaN(Date.parse(parsed['occurredAt']))
        ? new Date(parsed['occurredAt'])
        : new Date();

    const estimatedDeliveryAt =
      typeof parsed['estimatedDeliveryAt'] === 'string' &&
      !Number.isNaN(Date.parse(parsed['estimatedDeliveryAt']))
        ? new Date(parsed['estimatedDeliveryAt'])
        : null;

    return {
      trackingNumber,
      externalEventId,
      eventCode: rawCode as ShipmentTrackingEventCode,
      description: description.slice(0, 300),
      location: location ? location.slice(0, 160) : null,
      occurredAt,
      estimatedDeliveryAt,
    };
  }
}
