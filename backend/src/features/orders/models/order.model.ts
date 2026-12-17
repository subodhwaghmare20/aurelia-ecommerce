import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { envConfig } from '../../../config/env.config';
import type { AddressType } from '../../addresses/types/address.types';
import { paiseToRupees } from '../../cart/config/cart-rules.config';
import type { ShippingMethodCode } from '../../checkout/types/checkout.types';
import type {
  AppliedCampaignSnapshotDto,
  AppliedCouponSnapshotDto,
  ItemDiscountAllocationDto,
} from '../../promotions/types/promotion.types';
import type {
  PaymentProviderName,
  PaymentStatus,
  VerificationStatus,
} from '../../payments/types/payment.types';
import {
  isOrderCancellable,
  type OrderAddressSnapshotDto,
  type OrderDto,
  type OrderFulfillmentStatus,
  type OrderItemSnapshotDto,
  type OrderItemSpecificationSnapshotDto,
  type OrderListItemDto,
  type OrderRefundState,
  type OrderSource,
  type OrderStatusHistoryEventDto,
} from '../types/order.types';

export interface IOrderItemSubdocument {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  productName: string;
  productSlug: string;
  sku: string;
  variantId: string | null;
  productImage: string;
  selectedVariant: Record<string, string>;
  selectedSpecifications: OrderItemSpecificationSnapshotDto[];
  quantity: number;
  originalUnitPricePaise: number;
  discountPerUnitPaise: number;
  finalUnitPricePaise: number;
  discountPercentage: number;
  taxRateBps: number;
  taxPercentage: number;
  taxInclusive: boolean;
  taxAmountPaise: number;
  lineSubtotalPaise: number;
  lineTotalPaise: number;
}

export interface IOrderAddressSnapshot {
  fullName: string;
  mobile: string;
  alternateMobile: string | null;
  email: string | null;
  addressLine1: string;
  addressLine2: string;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  addressType: AddressType;
}

export interface IOrderDocument extends Document {
  orderNumber: string;
  user: Types.ObjectId;
  checkoutSession: Types.ObjectId;
  checkoutReference: string;
  payment: Types.ObjectId;
  paymentReference: string;
  providerPaymentId: string | null;
  source: OrderSource;
  idempotencyKey: string;
  items: IOrderItemSubdocument[];
  shippingAddressSnapshot: IOrderAddressSnapshot;
  billingAddressSnapshot: IOrderAddressSnapshot;
  shippingMethod: ShippingMethodCode;
  shippingOptionSnapshot: {
    code: ShippingMethodCode;
    name: string;
    estimatedDeliveryWindow: string;
    isEstimateOnly: boolean;
    description: string;
    chargePaise: number;
  };
  pricing: {
    subtotalPaise: number;
    itemDiscountsPaise: number;
    couponDiscountPaise: number;
    automaticDiscountPaise?: number;
    cartLevelDiscountPaise?: number;
    shippingDiscountPaise?: number;
    originalShippingChargesPaise?: number;
    netMerchandisePaise: number;
    shippingChargesPaise: number;
    taxAmountPaise: number;
    taxIncludedInPricesPaise: number;
    exclusiveTaxPaise: number;
    grandTotalPaise: number;
    currency: string;
  };
  appliedCouponSnapshots?: AppliedCouponSnapshotDto[];
  appliedCampaignSnapshots?: AppliedCampaignSnapshotDto[];
  itemDiscountAllocations?: ItemDiscountAllocationDto[];
  paymentSnapshot: {
    method: string | null;
    provider: PaymentProviderName;
    providerOrderId: string;
    providerPaymentId: string | null;
    status: PaymentStatus;
    verificationStatus: VerificationStatus;
    paidAt: Date | null;
  };
  fulfillmentStatus: OrderFulfillmentStatus;
  tracking: {
    carrierName: string | null;
    trackingNumber: string | null;
    trackingUrl: string | null;
    estimatedDeliveryAt: Date | null;
  };
  cancellation: {
    reason: string | null;
    requestedAt: Date | null;
    cancelledAt: Date | null;
    requestedBy: Types.ObjectId | null;
    inventoryRestored: boolean;
    refundStatus: OrderRefundState;
    refundReference: string | null;
  };
  inventorySynced: boolean;
  returnLockAt?: Date | null;
  fulfillmentWarehouse?: Types.ObjectId | null;
  assignedTo?: Types.ObjectId | null;
  assignedAt?: Date | null;
  confirmedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSpecSchema = new Schema<OrderItemSpecificationSnapshotDto>(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
    group: { type: String, trim: true, default: 'General' },
  },
  { _id: false },
);

const OrderItemSchema = new Schema<IOrderItemSubdocument>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    productSlug: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true },
    variantId: { type: String, trim: true, default: null },
    productImage: { type: String, required: true, trim: true },
    selectedVariant: { type: Schema.Types.Mixed, default: {} },
    selectedSpecifications: { type: [OrderItemSpecSchema], default: [] },
    quantity: { type: Number, required: true, min: 1 },
    originalUnitPricePaise: { type: Number, required: true, min: 0 },
    discountPerUnitPaise: { type: Number, required: true, min: 0 },
    finalUnitPricePaise: { type: Number, required: true, min: 0 },
    discountPercentage: { type: Number, required: true, min: 0, max: 100 },
    taxRateBps: { type: Number, required: true, min: 0 },
    taxPercentage: { type: Number, required: true, min: 0 },
    taxInclusive: { type: Boolean, required: true },
    taxAmountPaise: { type: Number, required: true, min: 0 },
    lineSubtotalPaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);

const OrderAddressSchema = new Schema<IOrderAddressSnapshot>(
  {
    fullName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    alternateMobile: { type: String, trim: true, default: null },
    email: { type: String, trim: true, default: null },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, required: true, trim: true },
    landmark: { type: String, trim: true, default: null },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    addressType: { type: String, enum: ['home', 'work', 'other'], required: true },
  },
  { _id: false },
);

const OrderSchema = new Schema<IOrderDocument>(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checkoutSession: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      unique: true,
    },
    checkoutReference: {
      type: String,
      required: true,
      trim: true,
    },
    payment: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
    },
    paymentReference: {
      type: String,
      required: true,
      trim: true,
    },
    providerPaymentId: {
      type: String,
      trim: true,
      default: null,
    },
    source: {
      type: String,
      enum: ['web_checkout', 'api'],
      default: 'web_checkout',
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    items: {
      type: [OrderItemSchema],
      required: true,
      validate: [(v: unknown[]) => Array.isArray(v) && v.length > 0, 'Order must contain items'],
    },
    shippingAddressSnapshot: {
      type: OrderAddressSchema,
      required: true,
    },
    billingAddressSnapshot: {
      type: OrderAddressSchema,
      required: true,
    },
    shippingMethod: {
      type: String,
      enum: ['standard', 'express'],
      required: true,
    },
    shippingOptionSnapshot: {
      code: { type: String, enum: ['standard', 'express'], required: true },
      name: { type: String, required: true, trim: true },
      estimatedDeliveryWindow: { type: String, required: true, trim: true },
      isEstimateOnly: { type: Boolean, default: true },
      description: { type: String, required: true, trim: true },
      chargePaise: { type: Number, required: true, min: 0 },
    },
    pricing: {
      subtotalPaise: { type: Number, required: true, min: 0 },
      itemDiscountsPaise: { type: Number, required: true, min: 0 },
      couponDiscountPaise: { type: Number, required: true, default: 0, min: 0 },
      automaticDiscountPaise: { type: Number, default: 0, min: 0 },
      cartLevelDiscountPaise: { type: Number, default: 0, min: 0 },
      shippingDiscountPaise: { type: Number, default: 0, min: 0 },
      originalShippingChargesPaise: { type: Number, default: 0, min: 0 },
      netMerchandisePaise: { type: Number, required: true, min: 0 },
      shippingChargesPaise: { type: Number, required: true, min: 0 },
      taxAmountPaise: { type: Number, required: true, min: 0 },
      taxIncludedInPricesPaise: { type: Number, required: true, min: 0 },
      exclusiveTaxPaise: { type: Number, required: true, min: 0 },
      grandTotalPaise: { type: Number, required: true, min: 1 },
      currency: { type: String, required: true, uppercase: true, default: 'INR' },
    },
    appliedCouponSnapshots: {
      type: [Schema.Types.Mixed],
      default: [],
    },
    appliedCampaignSnapshots: {
      type: [Schema.Types.Mixed],
      default: [],
    },
    itemDiscountAllocations: {
      type: [Schema.Types.Mixed],
      default: [],
    },
    paymentSnapshot: {
      method: { type: String, trim: true, default: null },
      provider: { type: String, enum: ['razorpay'], required: true, default: 'razorpay' },
      providerOrderId: { type: String, required: true, trim: true },
      providerPaymentId: { type: String, trim: true, default: null },
      status: { type: String, required: true },
      verificationStatus: { type: String, required: true },
      paidAt: { type: Date, default: null },
    },
    fulfillmentStatus: {
      type: String,
      enum: [
        'pending_confirmation',
        'confirmed',
        'processing',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancellation_requested',
        'cancelled',
        'return_requested',
        'returned',
      ],
      required: true,
      default: 'confirmed',
    },
    tracking: {
      carrierName: { type: String, trim: true, default: null },
      trackingNumber: { type: String, trim: true, default: null },
      trackingUrl: { type: String, trim: true, default: null },
      estimatedDeliveryAt: { type: Date, default: null },
    },
    cancellation: {
      reason: { type: String, trim: true, default: null, maxlength: 300 },
      requestedAt: { type: Date, default: null },
      cancelledAt: { type: Date, default: null },
      requestedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      inventoryRestored: { type: Boolean, default: false },
      refundStatus: {
        type: String,
        enum: ['not_required', 'pending_review', 'partially_refunded', 'refunded', 'failed'],
        default: 'not_required',
      },
      refundReference: { type: String, trim: true, default: null },
    },
    inventorySynced: {
      type: Boolean,
      default: false,
    },
    returnLockAt: {
      type: Date,
      default: null,
    },
    fulfillmentWarehouse: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
    },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

OrderSchema.index(
  { payment: 1 },
  { unique: true, partialFilterExpression: { payment: { $type: 'objectId' } } },
);
OrderSchema.index({ user: 1, createdAt: -1 });
OrderSchema.index({ user: 1, fulfillmentStatus: 1, createdAt: -1 });
OrderSchema.index({ createdAt: -1, fulfillmentStatus: 1 });
OrderSchema.index({ fulfillmentStatus: 1, createdAt: -1 });
OrderSchema.index({ 'paymentSnapshot.status': 1, createdAt: -1 });
OrderSchema.index({ assignedTo: 1, fulfillmentStatus: 1, createdAt: -1 });
OrderSchema.index({ fulfillmentWarehouse: 1, createdAt: -1 });

export const OrderModel = mongoose.model<IOrderDocument>('Order', OrderSchema);

function mapAddressSnapshot(addr: IOrderAddressSnapshot): OrderAddressSnapshotDto {
  return {
    fullName: addr.fullName,
    mobile: addr.mobile,
    alternateMobile: addr.alternateMobile ?? null,
    email: addr.email ?? null,
    addressLine1: addr.addressLine1,
    addressLine2: addr.addressLine2,
    landmark: addr.landmark ?? null,
    city: addr.city,
    state: addr.state,
    postalCode: addr.postalCode,
    country: addr.country,
    addressType: addr.addressType,
  };
}

function mapOrderItem(item: IOrderItemSubdocument): OrderItemSnapshotDto {
  return {
    itemId: item._id.toString(),
    productId: item.product.toString(),
    productName: item.productName,
    productSlug: item.productSlug,
    sku: item.sku,
    variantId: item.variantId ?? null,
    productImage: item.productImage,
    selectedVariant: item.selectedVariant ?? {},
    selectedSpecifications: (item.selectedSpecifications ?? []).map((spec) => ({
      key: spec.key,
      label: spec.label,
      value: spec.value,
      group: spec.group,
    })),
    quantity: item.quantity,
    originalUnitPricePaise: item.originalUnitPricePaise,
    originalUnitPrice: paiseToRupees(item.originalUnitPricePaise),
    discountPerUnitPaise: item.discountPerUnitPaise,
    discountPerUnit: paiseToRupees(item.discountPerUnitPaise),
    finalUnitPricePaise: item.finalUnitPricePaise,
    finalUnitPrice: paiseToRupees(item.finalUnitPricePaise),
    discountPercentage: item.discountPercentage,
    taxRateBps: item.taxRateBps,
    taxPercentage: item.taxPercentage,
    taxInclusive: item.taxInclusive,
    taxAmountPaise: item.taxAmountPaise,
    taxAmount: paiseToRupees(item.taxAmountPaise),
    lineSubtotalPaise: item.lineSubtotalPaise,
    lineSubtotal: paiseToRupees(item.lineSubtotalPaise),
    lineTotalPaise: item.lineTotalPaise,
    lineTotal: paiseToRupees(item.lineTotalPaise),
  };
}

export function mapOrderToDto(
  doc: IOrderDocument,
  statusHistory: readonly OrderStatusHistoryEventDto[] = [],
): OrderDto {
  const totalUnits = doc.items.reduce((sum, item) => sum + item.quantity, 0);
  const hasRegisteredTaxId = Boolean(envConfig.businessTaxRegistrationId);

  return {
    id: doc._id.toString(),
    orderNumber: doc.orderNumber,
    customerId: doc.user.toString(),
    checkoutSessionId: doc.checkoutSession.toString(),
    checkoutReference: doc.checkoutReference,
    source: doc.source,
    fulfillmentStatus: doc.fulfillmentStatus,
    itemCount: doc.items.length,
    totalUnits,
    items: doc.items.map(mapOrderItem),
    shippingAddress: mapAddressSnapshot(doc.shippingAddressSnapshot),
    billingAddress: mapAddressSnapshot(doc.billingAddressSnapshot),
    shippingOption: {
      method: doc.shippingOptionSnapshot.code,
      name: doc.shippingOptionSnapshot.name,
      estimatedDeliveryWindow: doc.shippingOptionSnapshot.estimatedDeliveryWindow,
      isEstimateOnly: doc.shippingOptionSnapshot.isEstimateOnly,
      description: doc.shippingOptionSnapshot.description,
      chargePaise: doc.shippingOptionSnapshot.chargePaise,
      charge: paiseToRupees(doc.shippingOptionSnapshot.chargePaise),
    },
    pricing: {
      subtotalPaise: doc.pricing.subtotalPaise,
      subtotal: paiseToRupees(doc.pricing.subtotalPaise),
      itemDiscountsPaise: doc.pricing.itemDiscountsPaise,
      itemDiscounts: paiseToRupees(doc.pricing.itemDiscountsPaise),
      couponDiscountPaise: doc.pricing.couponDiscountPaise,
      couponDiscount: paiseToRupees(doc.pricing.couponDiscountPaise),
      automaticDiscountPaise: doc.pricing.automaticDiscountPaise ?? 0,
      automaticDiscount: paiseToRupees(doc.pricing.automaticDiscountPaise ?? 0),
      cartLevelDiscountPaise: doc.pricing.cartLevelDiscountPaise ?? 0,
      cartLevelDiscount: paiseToRupees(doc.pricing.cartLevelDiscountPaise ?? 0),
      shippingDiscountPaise: doc.pricing.shippingDiscountPaise ?? 0,
      shippingDiscount: paiseToRupees(doc.pricing.shippingDiscountPaise ?? 0),
      originalShippingChargesPaise:
        doc.pricing.originalShippingChargesPaise ?? doc.pricing.shippingChargesPaise,
      originalShippingCharges: paiseToRupees(
        doc.pricing.originalShippingChargesPaise ?? doc.pricing.shippingChargesPaise,
      ),
      netMerchandisePaise: doc.pricing.netMerchandisePaise,
      netMerchandise: paiseToRupees(doc.pricing.netMerchandisePaise),
      shippingChargesPaise: doc.pricing.shippingChargesPaise,
      shippingCharges: paiseToRupees(doc.pricing.shippingChargesPaise),
      taxAmountPaise: doc.pricing.taxAmountPaise,
      taxAmount: paiseToRupees(doc.pricing.taxAmountPaise),
      taxIncludedInPricesPaise: doc.pricing.taxIncludedInPricesPaise,
      exclusiveTaxPaise: doc.pricing.exclusiveTaxPaise,
      grandTotalPaise: doc.pricing.grandTotalPaise,
      grandTotal: paiseToRupees(doc.pricing.grandTotalPaise),
      currency: doc.pricing.currency,
    },
    appliedCoupons: doc.appliedCouponSnapshots ?? [],
    appliedCampaigns: doc.appliedCampaignSnapshots ?? [],
    itemDiscountAllocations: doc.itemDiscountAllocations ?? [],
    payment: {
      paymentId: doc.payment.toString(),
      paymentReference: doc.paymentReference,
      provider: doc.paymentSnapshot.provider,
      providerOrderId: doc.paymentSnapshot.providerOrderId,
      providerPaymentId: doc.paymentSnapshot.providerPaymentId ?? doc.providerPaymentId ?? null,
      method: doc.paymentSnapshot.method ?? null,
      status: doc.paymentSnapshot.status,
      verificationStatus: doc.paymentSnapshot.verificationStatus,
      paidAt: doc.paymentSnapshot.paidAt ? doc.paymentSnapshot.paidAt.toISOString() : null,
    },
    tracking: {
      carrierName: doc.tracking?.carrierName ?? null,
      trackingNumber: doc.tracking?.trackingNumber ?? null,
      trackingUrl: doc.tracking?.trackingUrl ?? null,
      estimatedDeliveryAt: doc.tracking?.estimatedDeliveryAt
        ? doc.tracking.estimatedDeliveryAt.toISOString()
        : null,
      isShipmentIntegrated: Boolean(doc.tracking?.carrierName && doc.tracking?.trackingNumber),
    },
    cancellation: {
      eligible: isOrderCancellable(doc.fulfillmentStatus),
      reason: doc.cancellation?.reason ?? null,
      requestedAt: doc.cancellation?.requestedAt
        ? doc.cancellation.requestedAt.toISOString()
        : null,
      cancelledAt: doc.cancellation?.cancelledAt
        ? doc.cancellation.cancelledAt.toISOString()
        : null,
      inventoryRestored: Boolean(doc.cancellation?.inventoryRestored),
      refundStatus: doc.cancellation?.refundStatus ?? 'not_required',
      refundReference: doc.cancellation?.refundReference ?? null,
    },
    statusHistory,
    businessSummary: {
      documentTitle: hasRegisteredTaxId ? 'Order Invoice' : 'Order Summary Receipt',
      summaryReference: `${envConfig.orderInvoicePrefix}-${doc.orderNumber}`,
      legalName: envConfig.businessLegalName,
      address: envConfig.businessAddress,
      supportEmail: envConfig.businessSupportEmail,
      taxRegistrationId: envConfig.businessTaxRegistrationId,
      isFormalTaxInvoice: hasRegisteredTaxId,
      complianceNotice: hasRegisteredTaxId
        ? 'Issued with configured business tax registration credentials.'
        : 'Customer order summary only. Formal GST/tax invoice compliance activates once verified business tax credentials are configured.',
    },
    confirmedAt: doc.confirmedAt ? doc.confirmedAt.toISOString() : null,
    deliveredAt: doc.deliveredAt ? doc.deliveredAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function mapOrderToListItemDto(doc: IOrderDocument): OrderListItemDto {
  const totalUnits = doc.items.reduce((sum, item) => sum + item.quantity, 0);
  return {
    id: doc._id.toString(),
    orderNumber: doc.orderNumber,
    fulfillmentStatus: doc.fulfillmentStatus,
    paymentStatus: doc.paymentSnapshot.status,
    paymentMethod: doc.paymentSnapshot.method ?? null,
    itemCount: doc.items.length,
    totalUnits,
    grandTotalPaise: doc.pricing.grandTotalPaise,
    grandTotal: paiseToRupees(doc.pricing.grandTotalPaise),
    currency: doc.pricing.currency,
    cancellable: isOrderCancellable(doc.fulfillmentStatus),
    previewItems: doc.items.slice(0, 3).map((item) => ({
      productName: item.productName,
      productSlug: item.productSlug,
      productImage: item.productImage,
      quantity: item.quantity,
      sku: item.sku,
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
