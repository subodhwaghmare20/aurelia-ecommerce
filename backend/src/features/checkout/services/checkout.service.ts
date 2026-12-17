import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { AddressRepository } from '../../addresses/repositories/address.repository';
import { CartRepository } from '../../cart/repositories/cart.repository';
import { normalizeCouponCode } from '../../promotions/models/coupon.model';
import { CHECKOUT_RULES } from '../config/shipping-rules.config';
import type { ICheckoutSessionDocument } from '../models/checkout-session.model';
import { CheckoutRepository } from '../repositories/checkout.repository';
import type {
  CheckoutPricingSnapshotDto,
  CheckoutSessionDto,
  CheckoutSessionStatus,
  CheckoutValidationResultDto,
  ShippingMethodCode,
  ShippingMethodOptionDto,
} from '../types/checkout.types';
import { CheckoutSessionService, checkoutSessionService } from './checkout-session.service';
import {
  CheckoutValidationService,
  checkoutValidationService,
  type ComprehensiveCheckoutValidation,
} from './checkout-validation.service';

export class CheckoutService {
  constructor(
    private readonly checkoutRepo: CheckoutRepository = new CheckoutRepository(),
    private readonly cartRepo: CartRepository = new CartRepository(),
    private readonly addressRepo: AddressRepository = new AddressRepository(),
    private readonly validationService: CheckoutValidationService = checkoutValidationService,
    private readonly sessionService: CheckoutSessionService = checkoutSessionService,
  ) {}

  public async createSession(
    userId: string,
    requestedAddressId: string | null,
  ): Promise<CheckoutSessionDto> {
    const cart = await this.cartRepo.findByUserId(userId);
    if (!cart || cart.items.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Cannot start checkout with an empty shopping cart',
        [{ field: 'cart', message: 'EMPTY_CART' }],
      );
    }

    const addresses = await this.addressRepo.listByUser(userId);
    let selectedAddressDoc = requestedAddressId
      ? (addresses.find((a) => a._id.toString() === requestedAddressId) ?? null)
      : null;

    if (requestedAddressId && !selectedAddressDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Requested delivery address was not found');
    }

    if (!selectedAddressDoc) {
      selectedAddressDoc = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
    }

    const addressSnapshot = selectedAddressDoc
      ? this.validationService.buildAddressSnapshot(selectedAddressDoc)
      : null;

    const productIds = cart.items.map((item) => item.product.toString());
    const productsById = await this.cartRepo.findProductsMapByIds(productIds);

    const couponCodes = (cart.appliedCouponCodes ?? []).map(normalizeCouponCode).filter(Boolean);
    const evalResult = await this.validationService.evaluateCheckoutReadinessWithPromotions({
      userId,
      cart,
      productsById,
      address: addressSnapshot,
      addressStillExists: Boolean(selectedAddressDoc),
      shippingMethod: null,
      couponCodes,
    });

    if (evalResult.mutatedCartQuantities) {
      await this.cartRepo.saveCart(cart);
    }

    if (evalResult.evaluatedCart.summary.itemCount <= 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Your cart contains no purchasable items for checkout',
        [{ field: 'cart', message: 'NO_PURCHASABLE_ITEMS' }],
      );
    }

    const sessionId = new mongoose.Types.ObjectId();
    const initialStatus: CheckoutSessionStatus = addressSnapshot
      ? 'shipping_pending'
      : 'address_pending';
    const pricingSnapshot: CheckoutPricingSnapshotDto = {
      ...evalResult.evaluatedCart.summary,
      totalWeightGrams: evalResult.totalWeightGrams,
      selectedShippingMethod: null,
    };

    const digest = this.sessionService.computeIntegrityDigest({
      sessionId: sessionId.toString(),
      userId,
      address: addressSnapshot,
      shippingMethod: null,
      pricing: pricingSnapshot,
    });

    const created = await this.checkoutRepo.createSession({
      _id: sessionId,
      user: new mongoose.Types.ObjectId(userId),
      checkoutReference: this.sessionService.generateCheckoutReference(),
      cartReference: cart._id,
      selectedAddressReference: selectedAddressDoc?._id ?? null,
      addressSnapshot,
      appliedCouponCodes: couponCodes,
      shippingMethod: null,
      pricingSnapshot,
      integrityDigest: digest,
      reviewConfirmedAt: null,
      status: initialStatus,
      expiresAt: new Date(Date.now() + CHECKOUT_RULES.SESSION_TTL_MS),
    });

    return this.mapSessionDto(created, evalResult);
  }

  public async getSession(userId: string, sessionId: string): Promise<CheckoutSessionDto> {
    const { session, validation } = await this.loadAndRevalidateSession(userId, sessionId);
    return this.mapSessionDto(session, validation);
  }

  public async selectAddress(
    userId: string,
    sessionId: string,
    addressId: string,
  ): Promise<CheckoutSessionDto> {
    const session = await this.requireOwnedActiveSession(userId, sessionId);
    const address = await this.addressRepo.findOwnedById(userId, addressId);
    if (!address) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Delivery address not found');
    }

    const addressSnapshot = this.validationService.buildAddressSnapshot(address);
    session.selectedAddressReference = address._id;
    session.addressSnapshot = addressSnapshot;
    session.reviewConfirmedAt = null;
    session.status = session.shippingMethod ? 'review_ready' : 'shipping_pending';

    const { validation } = await this.revalidateAndPersistSession(session, userId);

    // If changing postal code invalidated a previously chosen express method, step cleanly back to shipping selection
    if (
      session.shippingMethod &&
      (!validation.selectedShippingOption || !validation.selectedShippingOption.available)
    ) {
      session.shippingMethod = null;
      session.status = 'shipping_pending';
      const refreshed = await this.revalidateAndPersistSession(session, userId);
      return this.mapSessionDto(refreshed.session, refreshed.validation);
    }

    return this.mapSessionDto(session, validation);
  }

  public async listShippingMethods(
    userId: string,
    sessionId: string,
  ): Promise<{
    readonly options: readonly ShippingMethodOptionDto[];
    readonly selectedMethod: ShippingMethodCode | null;
    readonly deliveryNote: string;
  }> {
    const { session, validation } = await this.loadAndRevalidateSession(userId, sessionId);
    if (!session.addressSnapshot) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Select a delivery address before viewing shipping methods',
      );
    }

    return {
      options: validation.shippingOptions,
      selectedMethod: session.shippingMethod,
      deliveryNote:
        'Delivery windows shown above are configurable estimates and not live courier SLA commitments.',
    };
  }

  public async selectShippingMethod(
    userId: string,
    sessionId: string,
    shippingMethod: ShippingMethodCode,
  ): Promise<CheckoutSessionDto> {
    const session = await this.requireOwnedActiveSession(userId, sessionId);
    if (!session.addressSnapshot) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Select a delivery address before choosing shipping method',
      );
    }

    session.shippingMethod = shippingMethod;
    session.reviewConfirmedAt = null;

    const { validation } = await this.revalidateAndPersistSession(session, userId, false);
    if (!validation.selectedShippingOption || !validation.selectedShippingOption.available) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        validation.selectedShippingOption?.unavailableReason ??
          'Selected shipping method is not available for this address',
        [{ field: 'shippingMethod', message: 'SHIPPING_METHOD_UNAVAILABLE' }],
      );
    }

    session.status = 'review_ready';
    const savedEval = await this.revalidateAndPersistSession(session, userId);
    return this.mapSessionDto(savedEval.session, savedEval.validation);
  }

  public async validateSession(
    userId: string,
    sessionId: string,
  ): Promise<CheckoutValidationResultDto> {
    const { session, validation } = await this.loadAndRevalidateSession(userId, sessionId);
    const dto = this.mapSessionDto(session, validation);

    return {
      valid: validation.valid,
      blockingIssues: validation.blockingIssues,
      warnings: validation.warnings,
      session: dto,
    };
  }

  public async getSummary(
    userId: string,
    sessionId: string,
  ): Promise<{
    readonly summary: CheckoutPricingSnapshotDto;
    readonly warnings: readonly CheckoutSessionDto['warnings'][number][];
    readonly valid: boolean;
  }> {
    const { session, validation } = await this.loadAndRevalidateSession(userId, sessionId);
    const dto = this.mapSessionDto(session, validation);
    return {
      summary: dto.summary,
      warnings: dto.warnings,
      valid: validation.valid,
    };
  }

  public async confirmReview(userId: string, sessionId: string): Promise<CheckoutSessionDto> {
    const { session, validation } = await this.loadAndRevalidateSession(userId, sessionId);

    if (!validation.valid) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        validation.blockingIssues[0] ??
          'Checkout validation failed; please review blocking issues.',
        validation.blockingIssues.map((msg) => ({ field: 'checkout', message: msg })),
      );
    }

    session.reviewConfirmedAt = new Date();
    session.status = 'payment_ready';
    const persisted = await this.revalidateAndPersistSession(session, userId);
    return this.mapSessionDto(persisted.session, persisted.validation);
  }

  public async applyCoupon(
    userId: string,
    sessionId: string,
    rawCode: string,
  ): Promise<CheckoutSessionDto> {
    const session = await this.requireOwnedActiveSession(userId, sessionId);
    const cart = await this.cartRepo.findByUserId(userId);
    if (!cart || cart.items.length === 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Shopping cart could not be found');
    }

    const code = normalizeCouponCode(rawCode);
    const existingCodes = (session.appliedCouponCodes ?? [])
      .map(normalizeCouponCode)
      .filter(Boolean);
    if (existingCodes.includes(code)) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Coupon "${code}" is already applied.`);
    }

    const candidateCodes = [...existingCodes, code];
    const selectedAddressDoc = session.selectedAddressReference
      ? await this.addressRepo.findOwnedById(userId, session.selectedAddressReference.toString())
      : null;

    if (selectedAddressDoc) {
      session.addressSnapshot = this.validationService.buildAddressSnapshot(selectedAddressDoc);
    }

    const productIds = cart.items.map((item) => item.product.toString());
    const productsById = await this.cartRepo.findProductsMapByIds(productIds);

    await this.validationService.evaluateCheckoutReadinessWithPromotions({
      userId,
      cart,
      productsById,
      address: session.addressSnapshot,
      addressStillExists: Boolean(selectedAddressDoc),
      shippingMethod: session.shippingMethod,
      couponCodes: candidateCodes,
      strictCouponValidation: true,
      excludeCheckoutSessionIdFromUsage: session._id.toString(),
    });

    session.appliedCouponCodes = candidateCodes;
    session.reviewConfirmedAt = null;
    if (session.status === 'payment_ready') {
      session.status = 'review_ready';
    }
    cart.appliedCouponCodes = candidateCodes;
    await this.cartRepo.saveCart(cart);

    const persisted = await this.revalidateAndPersistSession(session, userId);
    return this.mapSessionDto(persisted.session, persisted.validation);
  }

  public async removeCoupon(
    userId: string,
    sessionId: string,
    rawCode?: string,
  ): Promise<CheckoutSessionDto> {
    const session = await this.requireOwnedActiveSession(userId, sessionId);
    const normalized = rawCode ? normalizeCouponCode(rawCode) : null;
    session.appliedCouponCodes = normalized
      ? (session.appliedCouponCodes ?? []).filter((c) => normalizeCouponCode(c) !== normalized)
      : [];
    session.reviewConfirmedAt = null;
    if (session.status === 'payment_ready') {
      session.status = 'review_ready';
    }

    const cart = await this.cartRepo.findByUserId(userId);
    if (cart) {
      cart.appliedCouponCodes = [...session.appliedCouponCodes];
      await this.cartRepo.saveCart(cart);
    }

    const persisted = await this.revalidateAndPersistSession(session, userId);
    return this.mapSessionDto(persisted.session, persisted.validation);
  }

  public async validateCheckoutCoupon(
    userId: string,
    rawCode: string,
    checkoutSessionId?: string,
  ): Promise<
    CheckoutSessionDto | { readonly valid: boolean; readonly summary: CheckoutPricingSnapshotDto }
  > {
    if (checkoutSessionId) {
      return this.applyCoupon(userId, checkoutSessionId, rawCode);
    }
    const cart = await this.cartRepo.findByUserId(userId);
    if (!cart || cart.items.length === 0) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Shopping cart is empty.');
    }
    const code = normalizeCouponCode(rawCode);
    const candidateCodes = Array.from(
      new Set([...(cart.appliedCouponCodes ?? []).map(normalizeCouponCode), code].filter(Boolean)),
    );
    const productIds = cart.items.map((item) => item.product.toString());
    const productsById = await this.cartRepo.findProductsMapByIds(productIds);
    const validation = await this.validationService.evaluateCheckoutReadinessWithPromotions({
      userId,
      cart,
      productsById,
      address: null,
      addressStillExists: false,
      shippingMethod: null,
      couponCodes: candidateCodes,
      strictCouponValidation: true,
    });
    return {
      valid: true,
      summary: {
        ...validation.evaluatedCart.summary,
        totalWeightGrams: validation.totalWeightGrams,
        selectedShippingMethod: null,
      },
    };
  }

  private async requireOwnedActiveSession(
    userId: string,
    sessionId: string,
  ): Promise<ICheckoutSessionDocument> {
    const session = await this.checkoutRepo.findOwnedById(userId, sessionId);
    if (!session) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Checkout session not found');
    }

    if (session.status === 'completed') {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'This checkout session has already been completed and converted into an order.',
        [{ field: 'session', message: 'CHECKOUT_SESSION_COMPLETED' }],
      );
    }

    if (session.status === 'expired' || this.sessionService.isExpired(session.expiresAt)) {
      if (session.status !== 'expired') {
        session.status = 'expired';
        await this.checkoutRepo.saveSession(session);
      }
      throw new ApiError(
        HTTP_STATUS.GONE,
        'Your checkout session has expired. Please start a fresh checkout from your cart.',
        [{ field: 'session', message: 'CHECKOUT_SESSION_EXPIRED' }],
      );
    }

    return session;
  }

  private async loadAndRevalidateSession(
    userId: string,
    sessionId: string,
  ): Promise<{
    readonly session: ICheckoutSessionDocument;
    readonly validation: ComprehensiveCheckoutValidation;
  }> {
    const session = await this.requireOwnedActiveSession(userId, sessionId);
    return this.revalidateAndPersistSession(session, userId);
  }

  private async revalidateAndPersistSession(
    session: ICheckoutSessionDocument,
    userId: string,
    persist = true,
  ): Promise<{
    readonly session: ICheckoutSessionDocument;
    readonly validation: ComprehensiveCheckoutValidation;
  }> {
    const cart = await this.cartRepo.findByUserId(userId);
    if (!cart) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Shopping cart could not be found');
    }

    const selectedAddressDoc = session.selectedAddressReference
      ? await this.addressRepo.findOwnedById(userId, session.selectedAddressReference.toString())
      : null;

    if (selectedAddressDoc) {
      session.addressSnapshot = this.validationService.buildAddressSnapshot(selectedAddressDoc);
    }

    const productIds = cart.items.map((item) => item.product.toString());
    const productsById = await this.cartRepo.findProductsMapByIds(productIds);

    const validation = await this.validationService.evaluateCheckoutReadinessWithPromotions({
      userId,
      cart,
      productsById,
      address: session.addressSnapshot,
      addressStillExists: Boolean(selectedAddressDoc),
      shippingMethod: session.shippingMethod,
      couponCodes: session.appliedCouponCodes ?? [],
      excludeCheckoutSessionIdFromUsage: session._id.toString(),
    });

    if (validation.mutatedCartQuantities) {
      await this.cartRepo.saveCart(cart);
    }

    // If prices, availability, or shipping validity regressed after review confirmation, revert payment_ready
    if (!validation.valid && session.status === 'payment_ready') {
      session.status = 'review_ready';
      session.reviewConfirmedAt = null;
    }

    const pricingSnapshot: CheckoutPricingSnapshotDto = {
      ...validation.evaluatedCart.summary,
      totalWeightGrams: validation.totalWeightGrams,
      selectedShippingMethod: session.shippingMethod,
    };

    session.pricingSnapshot = pricingSnapshot;
    session.integrityDigest = this.sessionService.computeIntegrityDigest({
      sessionId: session._id.toString(),
      userId,
      address: session.addressSnapshot,
      shippingMethod: session.shippingMethod,
      pricing: pricingSnapshot,
    });

    if (persist) {
      await this.checkoutRepo.saveSession(session);
    }

    return { session, validation };
  }

  private mapSessionDto(
    session: ICheckoutSessionDocument,
    validation: ComprehensiveCheckoutValidation,
  ): CheckoutSessionDto {
    const pricingSnapshot: CheckoutPricingSnapshotDto = session.pricingSnapshot ?? {
      ...validation.evaluatedCart.summary,
      totalWeightGrams: validation.totalWeightGrams,
      selectedShippingMethod: session.shippingMethod,
    };

    return {
      sessionId: session._id.toString(),
      checkoutReference: session.checkoutReference,
      cartId: session.cartReference.toString(),
      status: session.status,
      selectedAddressId: session.selectedAddressReference?.toString() ?? null,
      selectedAddress: session.addressSnapshot,
      shippingMethod: session.shippingMethod,
      selectedShippingOption: validation.selectedShippingOption,
      items: validation.evaluatedCart.items,
      summary: pricingSnapshot,
      warnings: validation.warnings,
      reviewConfirmedAt: session.reviewConfirmedAt ? session.reviewConfirmedAt.toISOString() : null,
      paymentPreparationStatus:
        session.status === 'payment_ready' ? 'ready_for_module_12' : 'not_started',
      expiresAt: session.expiresAt.toISOString(),
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
    };
  }
}

export const checkoutService = new CheckoutService();
