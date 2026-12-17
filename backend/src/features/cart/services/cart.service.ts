import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { CART_RULES } from '../config/cart-rules.config';
import type { ICartDocument } from '../models/cart.model';
import { CartRepository } from '../repositories/cart.repository';
import { normalizeCouponCode } from '../../promotions/models/coupon.model';
import { promotionEngineService } from '../../promotions/services/promotion-engine.service';
import type {
  CartOwnerType,
  CartResponseData,
  CartValidationResponseData,
  CartWarningDto,
} from '../types/cart.types';
import { hashGuestCartToken, issueSignedGuestCartToken } from '../utils/guest-cart-token.util';
import type { AddCartItemInput, UpdateCartItemInput } from '../validators/cart.validator';
import { CartMergeService } from './cart-merge.service';
import { CartPricingService } from './cart-pricing.service';
import { CartValidationService } from './cart-validation.service';

export interface CartActorContext {
  readonly userId: string | null;
  readonly verifiedGuestToken: string | null;
}

export interface CartMutationResult {
  readonly cartData: CartResponseData;
  readonly newlyIssuedGuestToken: string | null;
  readonly clearGuestCookie: boolean;
  readonly createdNewLineItem?: boolean;
}

export class CartService {
  constructor(
    private readonly repository: CartRepository = new CartRepository(),
    private readonly validationService: CartValidationService = new CartValidationService(),
    private readonly pricingService: CartPricingService = new CartPricingService(validationService),
    private readonly mergeService: CartMergeService = new CartMergeService(
      repository,
      validationService,
    ),
  ) {}

  public async getCart(actor: CartActorContext): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    let cart: ICartDocument | null = null;

    if (actor.userId) {
      cart = await this.repository.findByUserId(actor.userId);
    } else if (actor.verifiedGuestToken) {
      const hash = hashGuestCartToken(actor.verifiedGuestToken);
      cart = await this.repository.findByGuestTokenHash(hash);
    }

    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);
    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  public async addItem(
    actor: CartActorContext,
    input: AddCartItemInput,
  ): Promise<CartMutationResult> {
    const product = await this.repository.findProductForMutation(input.productId);
    const { cart, ownerType, newlyIssuedGuestToken } =
      await this.resolveOrCreateWritableCart(actor);

    const normalizedVariant = input.variantId;
    const existingItem = cart.items.find(
      (item) =>
        item.product.toString() === input.productId &&
        (item.variantId ?? null) === (normalizedVariant ?? null),
    );

    const desiredQuantity = (existingItem?.quantity ?? 0) + input.quantity;
    const resolved = this.validationService.assertEligibleForMutation(
      product,
      normalizedVariant,
      desiredQuantity,
    );

    let createdNewLineItem = false;
    if (existingItem) {
      existingItem.quantity = desiredQuantity;
      existingItem.priceSnapshotPaise = resolved.unitSellingPricePaise;
      existingItem.updatedAt = new Date();
    } else {
      if (cart.items.length >= CART_RULES.MAX_DISTINCT_ITEMS) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Cart cannot contain more than ${CART_RULES.MAX_DISTINCT_ITEMS} distinct line items`,
        );
      }

      cart.items.push({
        product: new mongoose.Types.ObjectId(input.productId),
        variantId: resolved.normalizedVariantId,
        quantity: desiredQuantity,
        priceSnapshotPaise: resolved.unitSellingPricePaise,
        addedAt: new Date(),
        updatedAt: new Date(),
      });
      createdNewLineItem = true;
    }

    if (!actor.userId) {
      cart.expiresAt = new Date(Date.now() + CART_RULES.GUEST_CART_TTL_MS);
    }

    await this.repository.saveCart(cart);
    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);

    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken,
      clearGuestCookie: false,
      createdNewLineItem,
    };
  }

  public async updateItemQuantity(
    actor: CartActorContext,
    itemId: string,
    input: UpdateCartItemInput,
  ): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    const cart = await this.loadExistingCartOrThrow(actor);

    const targetItem = cart.items.find((item) => item._id.toString() === itemId);
    if (!targetItem) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Cart item not found');
    }

    const product = await this.repository.findProductForMutation(targetItem.product.toString());
    const resolved = this.validationService.assertEligibleForMutation(
      product,
      targetItem.variantId,
      input.quantity,
    );

    targetItem.quantity = input.quantity;
    targetItem.priceSnapshotPaise = resolved.unitSellingPricePaise;
    targetItem.updatedAt = new Date();

    if (!actor.userId) {
      cart.expiresAt = new Date(Date.now() + CART_RULES.GUEST_CART_TTL_MS);
    }

    await this.repository.saveCart(cart);
    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);

    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  public async removeItem(actor: CartActorContext, itemId: string): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    const cart = await this.loadExistingCartOrThrow(actor);

    const idx = cart.items.findIndex((item) => item._id.toString() === itemId);
    if (idx === -1) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Cart item not found');
    }

    cart.items.splice(idx, 1);

    if (!actor.userId) {
      cart.expiresAt = new Date(Date.now() + CART_RULES.GUEST_CART_TTL_MS);
    }

    await this.repository.saveCart(cart);
    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);

    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  public async clearCart(actor: CartActorContext): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    let cart: ICartDocument | null = null;

    if (actor.userId) {
      cart = await this.repository.findByUserId(actor.userId);
    } else if (actor.verifiedGuestToken) {
      cart = await this.repository.findByGuestTokenHash(
        hashGuestCartToken(actor.verifiedGuestToken),
      );
    }

    if (cart && (cart.items.length > 0 || (cart.appliedCouponCodes?.length ?? 0) > 0)) {
      cart.items.splice(0, cart.items.length);
      cart.appliedCouponCodes = [];
      await this.repository.saveCart(cart);
    }

    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);
    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  public async mergeGuestCart(
    userId: string,
    verifiedGuestToken: string | null,
  ): Promise<CartMutationResult> {
    const guestHash = verifiedGuestToken ? hashGuestCartToken(verifiedGuestToken) : null;
    const mergeSummary = await this.mergeService.mergeGuestCartIntoUser(userId, guestHash);
    const userCart = await this.repository.findByUserId(userId);
    const evaluated = await this.evaluateAndPersistAdjustments(
      userCart,
      'customer',
      mergeSummary.warnings,
      userId,
    );

    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: mergeSummary.guestCartCleared,
    };
  }

  public async validateCart(actor: CartActorContext): Promise<{
    readonly validation: CartValidationResponseData;
  }> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    let cart: ICartDocument | null = null;

    if (actor.userId) {
      cart = await this.repository.findByUserId(actor.userId);
    } else if (actor.verifiedGuestToken) {
      cart = await this.repository.findByGuestTokenHash(
        hashGuestCartToken(actor.verifiedGuestToken),
      );
    }

    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);
    const hasPayableItems = evaluated.cartData.summary.itemCount > 0;
    const valid = hasPayableItems && evaluated.blockingIssues.length === 0;

    return {
      validation: {
        valid,
        blockingIssues: hasPayableItems ? evaluated.blockingIssues : ['Shopping cart is empty'],
        warnings: evaluated.cartData.warnings,
        cart: evaluated.cartData,
      },
    };
  }

  public async applyCoupon(actor: CartActorContext, rawCode: string): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    const cart = await this.loadExistingCartOrThrow(actor);
    if (cart.items.length === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Add items to your cart before applying a coupon code.',
      );
    }

    const code = normalizeCouponCode(rawCode);
    const currentCodes = (cart.appliedCouponCodes ?? []).map(normalizeCouponCode).filter(Boolean);
    if (currentCodes.includes(code)) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `Coupon "${code}" is already applied.`);
    }

    const candidateCodes = [...currentCodes, code];
    const productIds = cart.items.map((item) => item.product.toString());
    const [productsMap, customerCtx] = await Promise.all([
      this.repository.findProductsMapByIds(productIds),
      promotionEngineService.buildCustomerEligibilityContext(actor.userId),
    ]);

    const evaluated = await this.pricingService.evaluateCartWithPromotions(
      cart,
      ownerType,
      productsMap,
      {
        customerCtx,
        couponCodesOverride: candidateCodes,
        strictCouponValidation: true,
      },
    );

    cart.appliedCouponCodes = candidateCodes;
    await this.repository.saveCart(cart);

    return {
      cartData: evaluated.responseData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  public async removeCoupon(
    actor: CartActorContext,
    rawCode?: string,
  ): Promise<CartMutationResult> {
    const ownerType: CartOwnerType = actor.userId ? 'customer' : 'guest';
    const cart = await this.loadExistingCartOrThrow(actor);
    const normalized = rawCode ? normalizeCouponCode(rawCode) : null;

    cart.appliedCouponCodes = normalized
      ? (cart.appliedCouponCodes ?? []).filter((c) => normalizeCouponCode(c) !== normalized)
      : [];
    await this.repository.saveCart(cart);

    const evaluated = await this.evaluateAndPersistAdjustments(cart, ownerType, [], actor.userId);
    return {
      cartData: evaluated.cartData,
      newlyIssuedGuestToken: null,
      clearGuestCookie: false,
    };
  }

  private async resolveOrCreateWritableCart(actor: CartActorContext): Promise<{
    readonly cart: ICartDocument;
    readonly ownerType: CartOwnerType;
    readonly newlyIssuedGuestToken: string | null;
  }> {
    if (actor.userId) {
      const cart = await this.repository.findOrCreateForUser(actor.userId);
      return { cart, ownerType: 'customer', newlyIssuedGuestToken: null };
    }

    const expiresAt = new Date(Date.now() + CART_RULES.GUEST_CART_TTL_MS);
    if (actor.verifiedGuestToken) {
      const hash = hashGuestCartToken(actor.verifiedGuestToken);
      const cart = await this.repository.findOrCreateForGuest(hash, expiresAt);
      return { cart, ownerType: 'guest', newlyIssuedGuestToken: null };
    }

    const freshToken = issueSignedGuestCartToken();
    const freshHash = hashGuestCartToken(freshToken);
    const cart = await this.repository.findOrCreateForGuest(freshHash, expiresAt);
    return { cart, ownerType: 'guest', newlyIssuedGuestToken: freshToken };
  }

  private async loadExistingCartOrThrow(actor: CartActorContext): Promise<ICartDocument> {
    let cart: ICartDocument | null = null;
    if (actor.userId) {
      cart = await this.repository.findByUserId(actor.userId);
    } else if (actor.verifiedGuestToken) {
      cart = await this.repository.findByGuestTokenHash(
        hashGuestCartToken(actor.verifiedGuestToken),
      );
    }

    if (!cart) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Shopping cart not found');
    }
    return cart;
  }

  private async evaluateAndPersistAdjustments(
    cart: ICartDocument | null,
    ownerType: CartOwnerType,
    extraWarnings: readonly CartWarningDto[] = [],
    userId: string | null = null,
  ): Promise<{
    readonly cartData: CartResponseData;
    readonly blockingIssues: readonly string[];
  }> {
    const productIds = cart ? cart.items.map((item) => item.product.toString()) : [];
    const [productsMap, customerCtx] = await Promise.all([
      this.repository.findProductsMapByIds(productIds),
      promotionEngineService.buildCustomerEligibilityContext(userId),
    ]);
    const evaluated = await this.pricingService.evaluateCartWithPromotions(
      cart,
      ownerType,
      productsMap,
      { extraWarnings, customerCtx },
    );

    if (cart && evaluated.mutatedStoredQuantities) {
      await this.repository.saveCart(cart);
    }

    return {
      cartData: evaluated.responseData,
      blockingIssues: evaluated.blockingIssues,
    };
  }
}

export const cartService = new CartService();
