import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ProductModel } from '../../../modules/products/models/product.model';
import { UserRepository } from '../../../modules/users/repositories/user.repository';
import { ApiError } from '../../../utils/api-error.util';
import { CartRepository } from '../../cart/repositories/cart.repository';
import { notificationDispatcherService } from '../../notifications/services/notification-dispatcher.service';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import { CheckoutRepository } from '../../checkout/repositories/checkout.repository';
import { CheckoutValidationService } from '../../checkout/services/checkout-validation.service';
import { PaymentRepository } from '../../payments/repositories/payment.repository';
import { couponRedemptionService } from '../../promotions/services/coupon-redemption.service';
import { mapOrderStatusHistoryToDto } from '../models/order-status-history.model';
import { mapOrderToDto, type IOrderDocument } from '../models/order.model';
import { OrderRepository } from '../repositories/order.repository';
import type { OrderDto, OrderItemSpecificationSnapshotDto } from '../types/order.types';
import { executeWithOptionalTransaction } from '../utils/transaction.util';
import { OrderInventoryService } from './order-inventory.service';

export interface PlaceOrderInput {
  readonly userId: string;
  readonly checkoutSessionId: string;
  readonly paymentId?: string;
  readonly idempotencyKey?: string;
}

export interface PlaceOrderResult {
  readonly order: OrderDto;
  readonly alreadyCreated: boolean;
}

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${y}${m}${d}-${suffix}`;
}

export class OrderPlacementService {
  constructor(
    private readonly orderRepository: OrderRepository = new OrderRepository(),
    private readonly checkoutRepository: CheckoutRepository = new CheckoutRepository(),
    private readonly cartRepository: CartRepository = new CartRepository(),
    private readonly paymentRepository: PaymentRepository = new PaymentRepository(),
    private readonly userRepository: UserRepository = new UserRepository(),
    private readonly checkoutValidation: CheckoutValidationService = new CheckoutValidationService(),
    private readonly inventoryService: OrderInventoryService = new OrderInventoryService(),
  ) {}

  public async placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
    // 1. Idempotency fast-path checks across checkoutSession, paymentId, and explicit key
    const existingBySession = await this.orderRepository.findByCheckoutSessionId(
      input.checkoutSessionId,
    );
    if (existingBySession) {
      return this.returnExistingOwnedOrder(existingBySession, input.userId);
    }

    if (input.idempotencyKey) {
      const existingByKey = await this.orderRepository.findByIdempotencyKey(input.idempotencyKey);
      if (existingByKey) {
        return this.returnExistingOwnedOrder(existingByKey, input.userId);
      }
    }

    if (input.paymentId) {
      const existingByPayment = await this.orderRepository.findByPaymentId(input.paymentId);
      if (existingByPayment) {
        return this.returnExistingOwnedOrder(existingByPayment, input.userId);
      }
    }

    // 2. Verify checkout session exists and belongs to the authenticated customer
    const sessionDoc = await this.checkoutRepository.findOwnedById(
      input.userId,
      input.checkoutSessionId,
    );
    if (!sessionDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Checkout session not found');
    }

    if (sessionDoc.status === 'completed') {
      const completedOrder = await this.orderRepository.findByCheckoutSessionId(
        input.checkoutSessionId,
      );
      if (completedOrder) {
        return this.returnExistingOwnedOrder(completedOrder, input.userId);
      }
    }

    if (sessionDoc.status === 'expired' || sessionDoc.expiresAt.getTime() <= Date.now()) {
      throw new ApiError(
        HTTP_STATUS.GONE,
        'Checkout session has expired. Please start a fresh checkout.',
        [{ field: 'checkoutSessionId', message: 'CHECKOUT_SESSION_EXPIRED' }],
      );
    }

    if (sessionDoc.status !== 'payment_ready') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'Checkout review and payment preparation must be completed before placing an order.',
        [{ field: 'checkoutSessionId', message: 'CHECKOUT_NOT_READY' }],
      );
    }

    // 3. Acquire an atomic short-lived placement lock on CheckoutSession to prevent double-submission races
    const lockCutoff = new Date(Date.now() - 2 * 60 * 1000);
    const lockedSession = await CheckoutSessionModel.findOneAndUpdate(
      {
        _id: sessionDoc._id,
        user: new mongoose.Types.ObjectId(input.userId),
        status: 'payment_ready',
        orderReference: null,
        $or: [{ orderPlacementLockedAt: null }, { orderPlacementLockedAt: { $lt: lockCutoff } }],
      },
      { $set: { orderPlacementLockedAt: new Date() } },
      { returnDocument: 'after' },
    ).exec();

    if (!lockedSession) {
      // Wait briefly in case an in-flight concurrent request is finishing order creation
      const createdWhileWaiting = await this.orderRepository.findByCheckoutSessionId(
        input.checkoutSessionId,
      );
      if (createdWhileWaiting) {
        return this.returnExistingOwnedOrder(createdWhileWaiting, input.userId);
      }
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'An order placement request is already in progress for this checkout session. Please wait a moment and refresh.',
        [{ field: 'checkoutSessionId', message: 'ORDER_PLACEMENT_IN_PROGRESS' }],
      );
    }

    try {
      // 4. Verify authoritative captured Payment record (never trust frontend payment status)
      const paymentDoc = input.paymentId
        ? await this.paymentRepository.findOwnedById(input.userId, input.paymentId)
        : await this.paymentRepository.findCapturedForSession(input.checkoutSessionId);

      if (!paymentDoc) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'No verified payment found for this checkout session. Complete payment first.',
          [{ field: 'paymentId', message: 'PAYMENT_REQUIRED' }],
        );
      }

      if (paymentDoc.checkoutSession.toString() !== input.checkoutSessionId) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'Payment record does not belong to this checkout session.',
        );
      }

      if (paymentDoc.status !== 'captured' || paymentDoc.verificationStatus !== 'verified') {
        const message =
          paymentDoc.status === 'authorized' || paymentDoc.status === 'pending'
            ? 'Payment is currently pending capture confirmation. Your order will be ready once capture is verified.'
            : 'Payment has not succeeded. Please complete a verified payment before placing your order.';
        throw new ApiError(HTTP_STATUS.CONFLICT, message, [
          { field: 'paymentStatus', message: `PAYMENT_STATUS_${paymentDoc.status.toUpperCase()}` },
        ]);
      }

      // 5. Retrieve latest cart, live products, specifications, and customer info
      const [cart, customer] = await Promise.all([
        this.cartRepository.findByUserId(input.userId),
        this.userRepository.findById(input.userId),
      ]);

      if (!cart || cart.items.length === 0) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'Shopping cart is empty and cannot be converted to an order.',
          [{ field: 'cart', message: 'EMPTY_CART' }],
        );
      }

      const productIds = cart.items.map((item) => item.product.toString());
      const [productsById, productSpecsDocs] = await Promise.all([
        this.cartRepository.findProductsMapByIds(productIds),
        ProductModel.find(
          { _id: { $in: productIds.map((id) => new mongoose.Types.ObjectId(id)) } },
          'specifications',
        )
          .lean()
          .exec(),
      ]);

      const specsMap = new Map<string, OrderItemSpecificationSnapshotDto[]>();
      for (const p of productSpecsDocs) {
        specsMap.set(
          p._id.toString(),
          (p.specifications ?? []).map((spec) => ({
            key: spec.key,
            label: spec.label,
            value: spec.value,
            group: spec.group || 'General',
          })),
        );
      }

      // 6. Re-evaluate authoritative pricing, item availability, promotions, taxes, and shipping on the backend
      const validation = await this.checkoutValidation.evaluateCheckoutReadinessWithPromotions({
        userId: input.userId,
        cart,
        productsById,
        address: lockedSession.addressSnapshot,
        addressStillExists: Boolean(lockedSession.addressSnapshot),
        shippingMethod: lockedSession.shippingMethod,
        couponCodes: lockedSession.appliedCouponCodes ?? [],
        excludeCheckoutSessionIdFromUsage: lockedSession._id.toString(),
      });

      if (validation.mutatedCartQuantities) {
        const shortageMessage =
          validation.warnings.find((w) => w.type === 'stock_adjusted')?.message ??
          'Insufficient stock available for one or more items after payment. Your order was not confirmed.';
        await this.paymentRepository.recordEvent({
          paymentId: paymentDoc._id.toString(),
          provider: paymentDoc.provider,
          eventType: 'order_inventory_shortage_after_capture',
          processingStatus: 'failed',
          errorMessage: shortageMessage,
          safePayloadMetadata: { checkoutSessionId: input.checkoutSessionId },
        });
        throw new ApiError(HTTP_STATUS.CONFLICT, shortageMessage, [
          { field: 'inventory', message: 'INSUFFICIENT_PRODUCT_STOCK' },
        ]);
      }

      if (
        !validation.valid ||
        !lockedSession.addressSnapshot ||
        !validation.selectedShippingOption
      ) {
        const issue =
          validation.blockingIssues[0] ?? 'Checkout validation failed during order confirmation.';
        await this.paymentRepository.recordEvent({
          paymentId: paymentDoc._id.toString(),
          provider: paymentDoc.provider,
          eventType: 'order_placement_blocked_validation',
          processingStatus: 'failed',
          errorMessage: issue,
          safePayloadMetadata: {
            checkoutSessionId: input.checkoutSessionId,
            blockingIssues: validation.blockingIssues,
          },
        });
        throw new ApiError(HTTP_STATUS.CONFLICT, issue, [
          { field: 'checkout', message: 'ORDER_VALIDATION_FAILED' },
        ]);
      }

      const summary = validation.evaluatedCart.summary;

      if (
        paymentDoc.amountMinor !== summary.totalPayablePaise ||
        paymentDoc.currency !== summary.currency
      ) {
        await this.paymentRepository.recordEvent({
          paymentId: paymentDoc._id.toString(),
          provider: paymentDoc.provider,
          eventType: 'order_placement_amount_mismatch',
          processingStatus: 'failed',
          errorMessage: 'Captured payment amount differs from live recalculated checkout total.',
          safePayloadMetadata: {
            paidMinor: paymentDoc.amountMinor,
            recalculatedMinor: summary.totalPayablePaise,
          },
        });
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'Product pricing changed since payment authorization. Automatic reconciliation is required before confirming this order.',
          [{ field: 'pricing', message: 'PAYMENT_AMOUNT_MISMATCH' }],
        );
      }

      const orderItemsPayload = validation.evaluatedCart.items.map((item) => {
        const discountPerUnitPaise = Math.max(
          0,
          item.unitOriginalPricePaise - item.unitSellingPricePaise,
        );
        const lineTotalPaise = item.taxInclusive
          ? item.lineSubtotalPaise
          : item.lineSubtotalPaise + item.lineTaxPaise;
        return {
          product: new mongoose.Types.ObjectId(item.productId),
          productName: item.name,
          productSlug: item.productSlug,
          sku: item.sku,
          variantId: item.variantId,
          productImage: item.imageUrl,
          selectedVariant: item.variantAttributes,
          selectedSpecifications: specsMap.get(item.productId) ?? [],
          quantity: item.quantity,
          originalUnitPricePaise: item.unitOriginalPricePaise,
          discountPerUnitPaise,
          finalUnitPricePaise: item.unitSellingPricePaise,
          discountPercentage: item.discountPercentage,
          taxRateBps: item.taxRateBps,
          taxPercentage: item.taxPercentage,
          taxInclusive: item.taxInclusive,
          taxAmountPaise: item.lineTaxPaise,
          lineSubtotalPaise: item.lineSubtotalPaise,
          lineTotalPaise,
        };
      });

      const orderNumber = generateOrderNumber();
      const canonicalIdempotencyKey =
        input.idempotencyKey?.trim() ||
        crypto
          .createHash('sha256')
          .update(`${input.userId}:${input.checkoutSessionId}:${paymentDoc._id.toString()}`)
          .digest('hex');

      const shippingAddr = lockedSession.addressSnapshot;
      const addressSnapshot = {
        fullName: shippingAddr.fullName,
        mobile: shippingAddr.mobile,
        alternateMobile: shippingAddr.alternateMobile ?? null,
        email: customer?.email ?? null,
        addressLine1: shippingAddr.addressLine1,
        addressLine2: shippingAddr.addressLine2,
        landmark: shippingAddr.landmark ?? null,
        city: shippingAddr.city,
        state: shippingAddr.state,
        postalCode: shippingAddr.postalCode,
        country: shippingAddr.country,
        addressType: shippingAddr.addressType,
      };

      const shippingOption = validation.selectedShippingOption;
      const confirmedAt = new Date();

      // 7-11. Atomic transaction (or atomic conditional updates + rollback compensation)
      const createdResult = await executeWithOptionalTransaction(async (txSession) => {
        const appliedDeductions = await this.inventoryService.deductStockForOrder(
          validation.evaluatedCart.items.map((item) => ({
            productId: item.productId,
            productName: item.name,
            variantId: item.variantId,
            sku: item.sku,
            quantity: item.quantity,
          })),
          txSession,
        );

        let createdOrder: IOrderDocument;
        try {
          createdOrder = await this.orderRepository.createOrder(
            {
              orderNumber,
              user: new mongoose.Types.ObjectId(input.userId),
              checkoutSession: lockedSession._id,
              checkoutReference: lockedSession.checkoutReference,
              payment: paymentDoc._id,
              paymentReference: paymentDoc.paymentReference,
              providerPaymentId: paymentDoc.providerPaymentId ?? null,
              source: 'web_checkout',
              idempotencyKey: canonicalIdempotencyKey,
              items: orderItemsPayload,
              shippingAddressSnapshot: addressSnapshot,
              billingAddressSnapshot: addressSnapshot,
              shippingMethod: shippingOption.code,
              shippingOptionSnapshot: {
                code: shippingOption.code,
                name: shippingOption.name,
                estimatedDeliveryWindow: shippingOption.estimatedDeliveryWindow,
                isEstimateOnly: shippingOption.isEstimateOnly,
                description: shippingOption.description,
                chargePaise: shippingOption.chargePaise,
              },
              pricing: {
                subtotalPaise: summary.subtotalPaise,
                itemDiscountsPaise: summary.productDiscountPaise,
                couponDiscountPaise: summary.couponDiscountPaise,
                automaticDiscountPaise: summary.automaticDiscountPaise ?? 0,
                cartLevelDiscountPaise: summary.cartLevelDiscountPaise ?? 0,
                shippingDiscountPaise: summary.shippingDiscountPaise ?? 0,
                originalShippingChargesPaise:
                  summary.originalShippingChargePaise ?? summary.shippingChargePaise,
                netMerchandisePaise: summary.netMerchandisePaise,
                shippingChargesPaise: summary.shippingChargePaise,
                taxAmountPaise: summary.totalTaxPaise,
                taxIncludedInPricesPaise: summary.taxIncludedInPricesPaise,
                exclusiveTaxPaise: summary.exclusiveTaxPaise,
                grandTotalPaise: summary.totalPayablePaise,
                currency: summary.currency,
              },
              appliedCouponSnapshots: [...(summary.appliedCoupons ?? [])],
              appliedCampaignSnapshots: [...(summary.appliedCampaigns ?? [])],
              itemDiscountAllocations: [...(summary.itemAllocations ?? [])],
              paymentSnapshot: {
                method: paymentDoc.providerMethod ?? paymentDoc.provider,
                provider: paymentDoc.provider,
                providerOrderId: paymentDoc.providerOrderId,
                providerPaymentId: paymentDoc.providerPaymentId ?? null,
                status: paymentDoc.status,
                verificationStatus: paymentDoc.verificationStatus,
                paidAt: paymentDoc.paidAt ?? confirmedAt,
              },
              fulfillmentStatus: 'confirmed',
              tracking: {
                carrierName: null,
                trackingNumber: null,
                trackingUrl: null,
                estimatedDeliveryAt: null,
              },
              cancellation: {
                reason: null,
                requestedAt: null,
                cancelledAt: null,
                requestedBy: null,
                inventoryRestored: false,
                refundStatus: 'not_required',
                refundReference: null,
              },
              inventorySynced: true,
              confirmedAt,
              deliveredAt: null,
            },
            txSession,
          );
        } catch (err) {
          // If standalone fallback threw after deducting stock (e.g. duplicate E11000 race), compensate inventory
          if (!txSession && appliedDeductions.length > 0) {
            await this.inventoryService
              .restoreDeductions(appliedDeductions, null)
              .catch(() => undefined);
          }
          throw err;
        }

        await this.orderRepository.recordInventoryMovements(
          appliedDeductions.map((d, idx) => ({
            productId: d.productId,
            variantId: d.variantId,
            sku: d.sku,
            warehouseId: d.warehouseId ?? null,
            orderId: createdOrder._id.toString(),
            orderNumber: createdOrder.orderNumber,
            movementType: 'order_deduction',
            quantityDelta: -d.quantity,
            previousStock: d.previousStock,
            newStock: d.newStock,
            reason: `Order ${createdOrder.orderNumber} placed`,
            idempotencyKey: `order-deduct:${createdOrder._id.toString()}:${d.sku}:${d.warehouseId ?? 'direct'}:${idx}`,
          })),
          txSession,
        );

        const h1 = await this.orderRepository.recordStatusHistory(
          {
            orderId: createdOrder._id.toString(),
            orderNumber: createdOrder.orderNumber,
            previousStatus: null,
            newStatus: 'pending_confirmation',
            description: `Order initiated for checkout reference ${lockedSession.checkoutReference}.`,
            occurredAt: new Date(confirmedAt.getTime() - 10),
            updatedBy: input.userId,
            actorRole: 'customer',
            eventSource: 'checkout_placement',
            metadata: {
              checkoutSessionId: input.checkoutSessionId,
            },
          },
          txSession,
        );

        const h2 = await this.orderRepository.recordStatusHistory(
          {
            orderId: createdOrder._id.toString(),
            orderNumber: createdOrder.orderNumber,
            previousStatus: 'pending_confirmation',
            newStatus: 'confirmed',
            description: `Payment (${paymentDoc.paymentReference}) verified and inventory reserved; order confirmed.`,
            occurredAt: confirmedAt,
            updatedBy: input.userId,
            actorRole: 'system',
            eventSource: 'payment_verification',
            metadata: {
              paymentId: paymentDoc._id.toString(),
              providerOrderId: paymentDoc.providerOrderId,
            },
          },
          txSession,
        );

        await CheckoutSessionModel.updateOne(
          { _id: lockedSession._id },
          {
            $set: {
              status: 'completed',
              completedAt: confirmedAt,
              orderReference: createdOrder._id,
              orderPlacementLockedAt: null,
            },
          },
          { session: txSession ?? undefined },
        ).exec();

        await couponRedemptionService.confirmRedemptionsForOrder(
          {
            customerId: input.userId,
            checkoutSessionId: input.checkoutSessionId,
            paymentId: paymentDoc._id.toString(),
            orderId: createdOrder._id.toString(),
            orderNumber: createdOrder.orderNumber,
            appliedCoupons: summary.appliedCoupons ?? [],
            appliedCampaigns: summary.appliedCampaigns ?? [],
          },
          txSession,
        );

        // Clear purchased customer cart items & coupons
        cart.items.splice(0, cart.items.length);
        cart.appliedCouponCodes = [];
        await cart.save({ session: txSession ?? undefined });

        return {
          order: mapOrderToDto(createdOrder, [h1, h2].map(mapOrderStatusHistoryToDto)),
          alreadyCreated: false,
        };
      });

      if (!createdResult.alreadyCreated) {
        const orderDto = createdResult.order;
        const formattedTotal = `INR ${(orderDto.pricing.grandTotalPaise / 100).toFixed(2)}`;
        void notificationDispatcherService.publishUserNotificationSafely({
          eventKey: 'order.confirmed',
          userId: input.userId,
          aggregateType: 'order',
          aggregateId: orderDto.id,
          idempotencyKey: `order.confirmed:${orderDto.id}`,
          vars: {
            orderNumber: orderDto.orderNumber,
            formattedTotal,
          },
          details: [
            { label: 'Order Number', value: orderDto.orderNumber },
            { label: 'Total Paid', value: formattedTotal },
            { label: 'Shipping Method', value: orderDto.shippingOption.name },
          ],
          actionUrl: `/account/orders/${orderDto.id}`,
        });
        void notificationDispatcherService.publishAdminAlertSafely({
          eventKey: 'order.created',
          requiredPermission: 'orders.admin.read',
          aggregateType: 'order',
          aggregateId: orderDto.id,
          idempotencyKey: `admin.order.created:${orderDto.id}`,
          vars: {
            orderNumber: orderDto.orderNumber,
            formattedTotal,
          },
          title: `New order ${orderDto.orderNumber}`,
          message: `New verified order ${orderDto.orderNumber} (${formattedTotal}) queued for fulfillment.`,
          actionUrl: `/admin/orders/${orderDto.id}`,
        });
      }

      return createdResult;
    } catch (error) {
      // Log payment/inventory conflict clearly if stock shortage happened after payment capture
      if (
        error instanceof ApiError &&
        error.errors.some(
          (e) =>
            e.message === 'INSUFFICIENT_VARIANT_STOCK' ||
            e.message === 'INSUFFICIENT_PRODUCT_STOCK',
        )
      ) {
        const pay = input.paymentId
          ? await this.paymentRepository.findOwnedById(input.userId, input.paymentId)
          : await this.paymentRepository.findCapturedForSession(input.checkoutSessionId);
        if (pay) {
          await this.paymentRepository
            .recordEvent({
              paymentId: pay._id.toString(),
              provider: pay.provider,
              eventType: 'order_inventory_shortage_after_capture',
              processingStatus: 'failed',
              errorMessage: error.message,
              safePayloadMetadata: { checkoutSessionId: input.checkoutSessionId },
            })
            .catch(() => undefined);
        }
      }

      // Recover gracefully from rare MongoDB E11000 duplicate key races
      if ((error as { code?: number })?.code === 11000) {
        const recovered =
          (await this.orderRepository.findByCheckoutSessionId(input.checkoutSessionId)) ??
          (input.idempotencyKey
            ? await this.orderRepository.findByIdempotencyKey(input.idempotencyKey)
            : null);
        if (recovered) {
          return this.returnExistingOwnedOrder(recovered, input.userId);
        }
      }

      throw error;
    } finally {
      // Release lock if session wasn't already completed
      await CheckoutSessionModel.updateOne(
        { _id: lockedSession._id, status: { $ne: 'completed' } },
        { $set: { orderPlacementLockedAt: null } },
      )
        .exec()
        .catch(() => undefined);
    }
  }

  private async returnExistingOwnedOrder(
    order: IOrderDocument,
    userId: string,
  ): Promise<PlaceOrderResult> {
    if (order.user.toString() !== userId) {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Access to this order is denied');
    }
    const history = await this.orderRepository.listStatusHistory(order._id.toString());
    return {
      order: mapOrderToDto(order, history.map(mapOrderStatusHistoryToDto)),
      alreadyCreated: true,
    };
  }
}

export const orderPlacementService = new OrderPlacementService();
