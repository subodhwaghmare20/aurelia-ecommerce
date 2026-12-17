import type { ProductItem } from '../../../shared/models/product.model';

export interface VariantAttributeOption {
  readonly value: string;
  readonly available: boolean;
  readonly selected: boolean;
}

export interface VariantAttributeGroup {
  readonly key: string;
  readonly label: string;
  readonly options: readonly VariantAttributeOption[];
}

export interface ProductOfferItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly isDemo: boolean;
}

export interface DeliveryCheckResult {
  readonly pincode: string;
  readonly isServiceable: boolean;
  readonly estimatedWindow: string;
  readonly shippingFeeNote: string;
  readonly isDemoNotice: string;
}

export type RecentlyViewedItem = ProductItem;
