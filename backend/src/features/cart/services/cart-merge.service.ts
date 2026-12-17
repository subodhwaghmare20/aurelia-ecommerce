import { CART_RULES } from '../config/cart-rules.config';
import { CartRepository } from '../repositories/cart.repository';
import type { CartWarningDto } from '../types/cart.types';
import { CartValidationService } from './cart-validation.service';

export interface MergeResultSummary {
  readonly warnings: readonly CartWarningDto[];
  readonly guestCartCleared: boolean;
}

export class CartMergeService {
  constructor(
    private readonly repository: CartRepository = new CartRepository(),
    private readonly validationService: CartValidationService = new CartValidationService(),
  ) {}

  /**
   * Idempotently merges a guest cart into the authenticated customer's cart.
   * Deduplicates matching (product, variantId) pairs, clamps combined quantities to stock &
   * purchase limits, drops unavailable guest items with explicit warnings, and deletes the
   * old guest cart so repeated merge calls are safe no-ops.
   */
  public async mergeGuestCartIntoUser(
    userId: string,
    guestCartTokenHash: string | null,
  ): Promise<MergeResultSummary> {
    if (!guestCartTokenHash) {
      return { warnings: [], guestCartCleared: false };
    }

    const guestCart = await this.repository.findByGuestTokenHash(guestCartTokenHash);
    if (!guestCart || guestCart.items.length === 0) {
      if (guestCart) {
        await this.repository.deleteGuestCartByHash(guestCartTokenHash);
      }
      return { warnings: [], guestCartCleared: true };
    }

    const userCart = await this.repository.findOrCreateForUser(userId);
    const productIds = guestCart.items.map((item) => item.product.toString());
    const productsMap = await this.repository.findProductsMapByIds(productIds);
    const warnings: CartWarningDto[] = [];

    for (const guestItem of guestCart.items) {
      const pid = guestItem.product.toString();
      const product = productsMap.get(pid);

      if (!product) {
        warnings.push({
          type: 'merge_note',
          productId: pid,
          message: 'An unavailable guest cart item was removed during sign-in merge.',
        });
        continue;
      }

      const resolved = this.validationService.resolveProductState(product, guestItem.variantId);
      if (!resolved.isPublishedAndActive || resolved.availableStock <= 0) {
        warnings.push({
          type: 'merge_note',
          productId: pid,
          message: `"${product.name}" is no longer available and was excluded while merging your guest cart.`,
        });
        continue;
      }

      const existing = userCart.items.find(
        (uItem) =>
          uItem.product.toString() === pid &&
          (uItem.variantId ?? null) === (guestItem.variantId ?? null),
      );

      if (existing) {
        const combined = existing.quantity + guestItem.quantity;
        const clamped = Math.min(combined, resolved.maxAllowedQuantity);
        if (clamped < combined) {
          warnings.push({
            type: 'merge_note',
            productId: pid,
            message: `Quantity for "${product.name}" capped at ${clamped} due to stock/order limits while merging your carts.`,
          });
        }
        existing.quantity = Math.max(1, clamped);
        existing.priceSnapshotPaise = resolved.unitSellingPricePaise;
        existing.updatedAt = new Date();
      } else {
        if (userCart.items.length >= CART_RULES.MAX_DISTINCT_ITEMS) {
          warnings.push({
            type: 'merge_note',
            productId: pid,
            message: `Cart distinct item limit (${CART_RULES.MAX_DISTINCT_ITEMS}) reached; "${product.name}" could not be merged.`,
          });
          continue;
        }

        const clampedQty = Math.min(guestItem.quantity, resolved.maxAllowedQuantity);
        if (clampedQty < guestItem.quantity) {
          warnings.push({
            type: 'merge_note',
            productId: pid,
            message: `Quantity for "${product.name}" adjusted to ${clampedQty} due to available stock while merging your guest cart.`,
          });
        }

        userCart.items.push({
          product: guestItem.product,
          variantId: guestItem.variantId ?? null,
          quantity: Math.max(1, clampedQty),
          priceSnapshotPaise: resolved.unitSellingPricePaise,
          addedAt: guestItem.addedAt ?? new Date(),
          updatedAt: new Date(),
        });
      }
    }

    if (
      (userCart.appliedCouponCodes?.length ?? 0) === 0 &&
      (guestCart.appliedCouponCodes?.length ?? 0) > 0
    ) {
      userCart.appliedCouponCodes = [...guestCart.appliedCouponCodes];
    }

    userCart.expiresAt = null;
    await this.repository.saveCart(userCart);
    await this.repository.deleteGuestCartByHash(guestCartTokenHash);

    return { warnings, guestCartCleared: true };
  }
}

export const cartMergeService = new CartMergeService();
