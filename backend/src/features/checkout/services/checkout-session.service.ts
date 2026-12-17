import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';
import type {
  CheckoutAddressSnapshotDto,
  CheckoutPricingSnapshotDto,
  ShippingMethodCode,
} from '../types/checkout.types';

export class CheckoutSessionService {
  public generateCheckoutReference(): string {
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `CHK-${Date.now().toString(36).toUpperCase()}-${suffix}`;
  }

  public computeIntegrityDigest(input: {
    readonly sessionId: string;
    readonly userId: string;
    readonly address: CheckoutAddressSnapshotDto | null;
    readonly shippingMethod: ShippingMethodCode | null;
    readonly pricing: CheckoutPricingSnapshotDto;
  }): string {
    const canonical = JSON.stringify({
      sessionId: input.sessionId,
      userId: input.userId,
      addressId: input.address?.addressId ?? null,
      postalCode: input.address?.postalCode ?? null,
      shippingMethod: input.shippingMethod,
      subtotalPaise: input.pricing.subtotalPaise,
      productDiscountPaise: input.pricing.productDiscountPaise,
      automaticDiscountPaise: input.pricing.automaticDiscountPaise ?? 0,
      couponDiscountPaise: input.pricing.couponDiscountPaise,
      shippingDiscountPaise: input.pricing.shippingDiscountPaise ?? 0,
      appliedCoupons: (input.pricing.appliedCoupons ?? []).map((c) => c.code),
      totalTaxPaise: input.pricing.totalTaxPaise,
      shippingChargePaise: input.pricing.shippingChargePaise,
      totalPayablePaise: input.pricing.totalPayablePaise,
      itemCount: input.pricing.itemCount,
    });

    return crypto.createHmac('sha256', envConfig.jwtRefreshSecret).update(canonical).digest('hex');
  }

  public isExpired(expiresAt: Date): boolean {
    return expiresAt.getTime() <= Date.now();
  }
}

export const checkoutSessionService = new CheckoutSessionService();
