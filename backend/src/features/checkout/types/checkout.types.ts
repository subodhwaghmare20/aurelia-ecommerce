import type { AddressType } from '../../addresses/types/address.types';
import type { CartItemDto, CartSummaryDto, CartWarningDto } from '../../cart/types/cart.types';

export type ShippingMethodCode = 'standard' | 'express';

export type CheckoutSessionStatus =
  | 'address_pending'
  | 'shipping_pending'
  | 'review_ready'
  | 'payment_ready'
  | 'completed'
  | 'expired';

export interface CheckoutAddressSnapshotDto {
  readonly addressId: string;
  readonly fullName: string;
  readonly mobile: string;
  readonly alternateMobile: string | null;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly landmark: string | null;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
  readonly addressType: AddressType;
}

export interface ShippingMethodOptionDto {
  readonly code: ShippingMethodCode;
  readonly name: string;
  readonly estimatedDeliveryWindow: string;
  readonly isEstimateOnly: boolean;
  readonly description: string;
  readonly chargePaise: number;
  readonly charge: number;
  readonly available: boolean;
  readonly unavailableReason: string | null;
}

export interface CheckoutPricingSnapshotDto extends CartSummaryDto {
  readonly totalWeightGrams: number;
  readonly selectedShippingMethod: ShippingMethodCode | null;
}

export interface CheckoutSessionDto {
  readonly sessionId: string;
  readonly checkoutReference: string;
  readonly cartId: string;
  readonly status: CheckoutSessionStatus;
  readonly selectedAddressId: string | null;
  readonly selectedAddress: CheckoutAddressSnapshotDto | null;
  readonly shippingMethod: ShippingMethodCode | null;
  readonly selectedShippingOption: ShippingMethodOptionDto | null;
  readonly items: readonly CartItemDto[];
  readonly summary: CheckoutPricingSnapshotDto;
  readonly warnings: readonly CartWarningDto[];
  readonly reviewConfirmedAt: string | null;
  readonly paymentPreparationStatus: 'not_started' | 'ready_for_module_12';
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CheckoutValidationResultDto {
  readonly valid: boolean;
  readonly blockingIssues: readonly string[];
  readonly warnings: readonly CartWarningDto[];
  readonly session: CheckoutSessionDto;
}
