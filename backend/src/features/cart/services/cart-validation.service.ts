import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { CART_RULES, rupeesToPaise } from '../config/cart-rules.config';
import type {
  LeanCartProductRecord,
  LeanCartVariant,
  PopulatedCategoryOrBrand,
} from '../repositories/cart.repository';
import type { Types } from 'mongoose';

export interface ResolvedProductVariantState {
  readonly isPublishedAndActive: boolean;
  readonly unavailableReason: string | null;
  readonly matchedVariant: LeanCartVariant | null;
  readonly normalizedVariantId: string | null;
  readonly variantAttributes: Readonly<Record<string, string>>;
  readonly sku: string;
  readonly imageUrl: string;
  readonly availableStock: number;
  readonly maxAllowedQuantity: number;
  readonly unitSellingPricePaise: number;
  readonly unitOriginalPricePaise: number;
  readonly discountPercentage: number;
  readonly brandName: string;
  readonly categoryName: string;
  readonly categorySlug: string;
}

function normalizeVariantAttributes(
  raw: Map<string, string> | Record<string, string> | undefined,
): Readonly<Record<string, string>> {
  if (!raw) {
    return {};
  }
  if (raw instanceof Map) {
    const out: Record<string, string> = {};
    for (const [k, v] of raw.entries()) {
      out[k] = v;
    }
    return out;
  }
  return { ...raw };
}

function extractRef(
  ref: PopulatedCategoryOrBrand | Types.ObjectId,
  fallbackName: string,
): { readonly name: string; readonly slug: string } {
  if (ref && typeof ref === 'object' && 'name' in ref && 'slug' in ref) {
    return { name: ref.name, slug: ref.slug };
  }
  return { name: fallbackName, slug: '' };
}

export class CartValidationService {
  public resolveProductState(
    product: LeanCartProductRecord,
    variantId: string | null,
  ): ResolvedProductVariantState {
    const brand = extractRef(product.brand, 'Aurelia');
    const category = extractRef(product.category, 'General');

    const activeVariants = (product.variants ?? []).filter((v) => v.isActive);
    const hasVariants = (product.variants ?? []).length > 0;
    const normalizedVariantId = variantId ? variantId.trim().toUpperCase() : null;

    let matchedVariant: LeanCartVariant | null = null;
    if (normalizedVariantId) {
      matchedVariant =
        (product.variants ?? []).find(
          (v) => v.variantSku.trim().toUpperCase() === normalizedVariantId,
        ) ?? null;
    }

    const baseSellingPaise = rupeesToPaise(product.pricing.sellingPrice);
    const baseOriginalPaise = Math.max(
      baseSellingPaise,
      rupeesToPaise(product.pricing.originalPrice),
    );

    const variantSellingPaise =
      matchedVariant && matchedVariant.priceOverride !== null
        ? rupeesToPaise(matchedVariant.priceOverride)
        : baseSellingPaise;

    // Never allow fake discount if variant override exceeds catalog originalPrice
    const unitOriginalPricePaise = Math.max(baseOriginalPaise, variantSellingPaise);
    const discountPercentage =
      unitOriginalPricePaise > variantSellingPaise && unitOriginalPricePaise > 0
        ? Math.round(
            ((unitOriginalPricePaise - variantSellingPaise) * 100) / unitOriginalPricePaise,
          )
        : 0;

    const variantImage = matchedVariant?.images?.[0]?.url;
    const imageUrl = variantImage || product.mainImage?.url || '/images/products/headphones.svg';

    const publishedOk =
      product.publicationStatus === 'published' &&
      product.status !== 'draft' &&
      product.status !== 'archived';

    let unavailableReason: string | null = null;
    let availableStock = 0;

    if (!publishedOk) {
      unavailableReason = 'Product has been discontinued or is no longer published.';
    } else if (normalizedVariantId && (!matchedVariant || !matchedVariant.isActive)) {
      unavailableReason = 'Selected product variant is no longer available.';
    } else if (!normalizedVariantId && hasVariants && activeVariants.length > 0) {
      unavailableReason = 'A product variant must be selected for this item.';
    } else if (product.status === 'out_of_stock' || product.availability === 'out_of_stock') {
      availableStock = 0;
    } else if (matchedVariant) {
      availableStock = Math.max(0, matchedVariant.stockQuantity);
    } else {
      availableStock = Math.max(0, product.stockCount);
    }

    const maxAllowedQuantity =
      availableStock > 0 ? Math.min(availableStock, CART_RULES.MAX_QUANTITY_PER_ITEM) : 0;

    return {
      isPublishedAndActive: publishedOk && unavailableReason === null,
      unavailableReason,
      matchedVariant,
      normalizedVariantId,
      variantAttributes: normalizeVariantAttributes(matchedVariant?.attributes),
      sku: matchedVariant?.variantSku ?? product.sku,
      imageUrl,
      availableStock,
      maxAllowedQuantity,
      unitSellingPricePaise: variantSellingPaise,
      unitOriginalPricePaise,
      discountPercentage,
      brandName: brand.name,
      categoryName: category.name,
      categorySlug: category.slug,
    };
  }

  public assertEligibleForMutation(
    product: LeanCartProductRecord | null,
    variantId: string | null,
    targetQuantity: number,
  ): ResolvedProductVariantState {
    if (!product) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found');
    }

    if (
      product.publicationStatus !== 'published' ||
      product.status === 'draft' ||
      product.status === 'archived'
    ) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'This product is not published or available for purchase',
        [{ field: 'productId', message: 'PRODUCT_UNAVAILABLE' }],
      );
    }

    const allVariants = product.variants ?? [];
    const activeVariants = allVariants.filter((v) => v.isActive);
    const normalizedVariantId = variantId ? variantId.trim().toUpperCase() : null;

    if (activeVariants.length > 0 && !normalizedVariantId) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'Please select a valid product variant before adding to cart',
        [{ field: 'variantId', message: 'VARIANT_REQUIRED' }],
      );
    }

    if (normalizedVariantId) {
      const matched = allVariants.find(
        (v) => v.variantSku.trim().toUpperCase() === normalizedVariantId,
      );
      if (!matched || !matched.isActive) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          'The selected product variant is invalid or inactive',
          [{ field: 'variantId', message: 'INVALID_VARIANT' }],
        );
      }
    }

    const resolved = this.resolveProductState(product, normalizedVariantId);

    if (resolved.availableStock <= 0) {
      throw new ApiError(HTTP_STATUS.CONFLICT, `${product.name} is currently out of stock`, [
        { field: 'quantity', message: 'OUT_OF_STOCK' },
      ]);
    }

    if (targetQuantity > CART_RULES.MAX_QUANTITY_PER_ITEM) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `You can purchase at most ${CART_RULES.MAX_QUANTITY_PER_ITEM} units of "${product.name}" per order`,
        [{ field: 'quantity', message: 'PURCHASE_LIMIT_EXCEEDED' }],
      );
    }

    if (targetQuantity > resolved.availableStock) {
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `Only ${resolved.availableStock} unit${resolved.availableStock === 1 ? '' : 's'} available for "${product.name}"`,
        [{ field: 'quantity', message: 'INSUFFICIENT_STOCK' }],
      );
    }

    return resolved;
  }
}

export const cartValidationService = new CartValidationService();
