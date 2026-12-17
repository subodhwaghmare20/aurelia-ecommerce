import mongoose from 'mongoose';
import { ProductModel } from '../../../modules/products/models/product.model';
import {
  mapProductToPublicDto,
  type LeanProductRecord,
} from '../../../modules/products/repositories/product.repository';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import { WishlistItemModel, type WishlistItemDocument } from '../models/wishlist-item.model';

const PUBLIC_PROJECTION = '-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata';

export class WishlistRepository {
  public async findPaginatedByUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{
    readonly items: readonly WishlistItemDocument[];
    readonly totalItems: number;
  }> {
    const skip = (page - 1) * limit;
    const [items, totalItems] = await Promise.all([
      WishlistItemModel.find({ user: userId })
        .sort({ addedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean<WishlistItemDocument[]>()
        .exec(),
      WishlistItemModel.countDocuments({ user: userId }).exec(),
    ]);
    return { items, totalItems };
  }

  public async getAllProductIdsForUser(userId: string): Promise<readonly string[]> {
    const docs = await WishlistItemModel.find({ user: userId })
      .sort({ addedAt: -1 })
      .select('product')
      .lean<Array<{ product: mongoose.Types.ObjectId }>>()
      .exec();
    return docs.map((d) => d.product.toString());
  }

  public async countByUser(userId: string): Promise<number> {
    return WishlistItemModel.countDocuments({ user: userId }).exec();
  }

  public async findPublicProductsByIds(
    productIds: readonly mongoose.Types.ObjectId[],
  ): Promise<ReadonlyMap<string, PublicProductDto>> {
    if (productIds.length === 0) {
      return new Map();
    }

    const docs = (await ProductModel.find({
      _id: { $in: productIds },
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean()) as unknown as LeanProductRecord[];

    const map = new Map<string, PublicProductDto>();
    for (const doc of docs) {
      const dto = mapProductToPublicDto(doc);
      map.set(dto.id, dto);
    }
    return map;
  }

  public async findEligiblePublicProduct(productId: string): Promise<PublicProductDto | null> {
    const doc = (await ProductModel.findOne({
      _id: productId,
      status: { $in: ['active', 'out_of_stock'] },
      publicationStatus: 'published',
    })
      .select(PUBLIC_PROJECTION)
      .populate('brand', 'name slug')
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean()) as unknown as LeanProductRecord | null;

    return doc ? mapProductToPublicDto(doc) : null;
  }

  public async upsertWishlistItem(
    userId: string,
    productId: string,
  ): Promise<{ readonly item: WishlistItemDocument; readonly created: boolean }> {
    const existing = await WishlistItemModel.findOne({ user: userId, product: productId })
      .lean<WishlistItemDocument>()
      .exec();

    if (existing) {
      return { item: existing, created: false };
    }

    const createdDoc = await WishlistItemModel.findOneAndUpdate(
      { user: userId, product: productId },
      { $setOnInsert: { user: userId, product: productId, addedAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    )
      .lean<WishlistItemDocument>()
      .exec();

    if (!createdDoc) {
      throw new Error('Failed to persist wishlist item');
    }

    return {
      item: createdDoc,
      created: true,
    };
  }

  public async deleteOneForUser(userId: string, productId: string): Promise<boolean> {
    const res = await WishlistItemModel.deleteOne({ user: userId, product: productId }).exec();
    return res.deletedCount > 0;
  }

  public async clearForUser(userId: string): Promise<number> {
    const res = await WishlistItemModel.deleteMany({ user: userId }).exec();
    return res.deletedCount;
  }
}

export const wishlistRepository = new WishlistRepository();
