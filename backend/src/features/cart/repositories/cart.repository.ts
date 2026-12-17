import mongoose, { type Types } from 'mongoose';
import type { IProductDocument } from '../../../modules/products/models/product.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import type {
  ProductAvailability,
  ProductImageAsset,
  ProductPublicationStatus,
  ProductStatus,
  ProductType,
} from '../../../modules/products/types/product.types';
import { CART_RULES } from '../config/cart-rules.config';
import { CartModel, type ICartDocument } from '../models/cart.model';

export interface PopulatedCategoryOrBrand {
  _id: Types.ObjectId;
  name: string;
  slug: string;
}

export interface LeanCartVariant {
  variantSku: string;
  attributes?: Map<string, string> | Record<string, string>;
  priceOverride: number | null;
  images?: ProductImageAsset[];
  inventoryId: string;
  stockQuantity: number;
  isActive: boolean;
}

export interface LeanCartProductRecord {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  sku: string;
  brand: PopulatedCategoryOrBrand | Types.ObjectId;
  category: PopulatedCategoryOrBrand | Types.ObjectId;
  productType: ProductType;
  status: ProductStatus;
  publicationStatus: ProductPublicationStatus;
  availability: ProductAvailability;
  stockCount: number;
  pricing: {
    sellingPrice: number;
    originalPrice: number;
    discountPercentage: number;
    taxPercentage: number;
    taxInclusive: boolean;
    currency: string;
  };
  mainImage: ProductImageAsset;
  variants?: LeanCartVariant[];
  tags?: string[];
  dimensions?: {
    weightGrams?: number;
  };
  shippingInfo?: {
    freeShippingEligible: boolean;
    estimatedDispatchDays: number;
    shippingWeightGrams?: number;
  };
}

export class CartRepository {
  public async findByUserId(userId: string): Promise<ICartDocument | null> {
    if (!mongoose.isValidObjectId(userId)) {
      return null;
    }
    return CartModel.findOne({ user: new mongoose.Types.ObjectId(userId) }).exec();
  }

  public async findByGuestTokenHash(hash: string): Promise<ICartDocument | null> {
    if (!hash) {
      return null;
    }
    return CartModel.findOne({
      guestCartTokenHash: hash,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    }).exec();
  }

  public async findOrCreateForUser(userId: string): Promise<ICartDocument> {
    const existing = await this.findByUserId(userId);
    if (existing) {
      return existing;
    }

    try {
      return await CartModel.create({
        user: new mongoose.Types.ObjectId(userId),
        currency: CART_RULES.CURRENCY,
        items: [],
        expiresAt: null,
      });
    } catch (err) {
      // Recover safely from concurrent first-time cart creation race
      if ((err as { code?: number })?.code === 11000) {
        const refetched = await this.findByUserId(userId);
        if (refetched) {
          return refetched;
        }
      }
      throw err;
    }
  }

  public async findOrCreateForGuest(hash: string, expiresAt: Date): Promise<ICartDocument> {
    const existing = await this.findByGuestTokenHash(hash);
    if (existing) {
      existing.expiresAt = expiresAt;
      return existing;
    }

    try {
      return await CartModel.create({
        guestCartTokenHash: hash,
        currency: CART_RULES.CURRENCY,
        items: [],
        expiresAt,
      });
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        const refetched = await this.findByGuestTokenHash(hash);
        if (refetched) {
          return refetched;
        }
      }
      throw err;
    }
  }

  public async saveCart(cart: ICartDocument): Promise<ICartDocument> {
    return cart.save();
  }

  public async deleteGuestCartByHash(hash: string): Promise<number> {
    if (!hash) {
      return 0;
    }
    const result = await CartModel.deleteOne({ guestCartTokenHash: hash }).exec();
    return result.deletedCount ?? 0;
  }

  public async findProductForMutation(productId: string): Promise<LeanCartProductRecord | null> {
    if (!mongoose.isValidObjectId(productId)) {
      return null;
    }

    const doc = (await ProductModel.findById(productId)
      .select('-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata')
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .lean()) as unknown as LeanCartProductRecord | null;

    return doc;
  }

  public async findProductsMapByIds(
    productIds: readonly string[],
  ): Promise<Map<string, LeanCartProductRecord>> {
    const uniqueObjectIds = Array.from(new Set(productIds))
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const map = new Map<string, LeanCartProductRecord>();
    if (uniqueObjectIds.length === 0) {
      return map;
    }

    const docs = (await ProductModel.find({ _id: { $in: uniqueObjectIds } })
      .select('-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata')
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .lean()) as unknown as LeanCartProductRecord[];

    for (const doc of docs) {
      map.set(doc._id.toString(), doc);
    }

    return map;
  }
}

export type CartProductDocType = IProductDocument;
