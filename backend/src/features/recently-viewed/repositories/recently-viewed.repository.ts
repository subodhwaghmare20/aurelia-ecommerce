import mongoose from 'mongoose';
import { ProductModel } from '../../../modules/products/models/product.model';
import {
  mapProductToPublicDto,
  type LeanProductRecord,
} from '../../../modules/products/repositories/product.repository';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import {
  RecentlyViewedItemModel,
  type RecentlyViewedItemDocument,
} from '../models/recently-viewed-item.model';
import {
  MAX_RECENTLY_VIEWED_HISTORY,
  type MergeHistoryEntry,
} from '../validators/recently-viewed.validator';

const PUBLIC_PROJECTION = '-pricing.costPrice -pricing.minimumSellingPrice -internalMetadata';

export class RecentlyViewedRepository {
  public async findPublishedProductById(productId: string): Promise<PublicProductDto | null> {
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

  public async findPublishedProductsByIds(
    productIds: readonly string[],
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

  public async upsertVisit(
    userId: string,
    productId: string,
    viewedAt = new Date(),
  ): Promise<void> {
    await RecentlyViewedItemModel.updateOne(
      { user: userId, product: productId },
      { $set: { viewedAt } },
      { upsert: true },
    ).exec();

    await this.trimBeyondLimit(userId, MAX_RECENTLY_VIEWED_HISTORY);
  }

  public async bulkMergeVisits(
    userId: string,
    entries: readonly MergeHistoryEntry[],
  ): Promise<number> {
    if (entries.length === 0) {
      return 0;
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const ops = entries.map((entry) => ({
      updateOne: {
        filter: {
          user: userObjectId,
          product: new mongoose.Types.ObjectId(entry.productId),
        },
        update: {
          $max: { viewedAt: entry.viewedAt },
        },
        upsert: true,
      },
    }));

    await RecentlyViewedItemModel.bulkWrite(ops, { ordered: false });
    await this.trimBeyondLimit(userId, MAX_RECENTLY_VIEWED_HISTORY);
    return entries.length;
  }

  public async listRecentByUser(
    userId: string,
    limit: number,
    excludeProductId: string | null = null,
  ): Promise<readonly RecentlyViewedItemDocument[]> {
    const filter: Record<string, unknown> = { user: userId };
    if (excludeProductId) {
      filter['product'] = { $ne: excludeProductId };
    }

    return RecentlyViewedItemModel.find(filter)
      .sort({ viewedAt: -1 })
      .limit(limit)
      .lean<RecentlyViewedItemDocument[]>()
      .exec();
  }

  public async deleteOneForUser(userId: string, productId: string): Promise<boolean> {
    const res = await RecentlyViewedItemModel.deleteOne({
      user: userId,
      product: productId,
    }).exec();
    return res.deletedCount > 0;
  }

  public async clearForUser(userId: string): Promise<number> {
    const res = await RecentlyViewedItemModel.deleteMany({ user: userId }).exec();
    return res.deletedCount;
  }

  private async trimBeyondLimit(userId: string, maxItems: number): Promise<void> {
    const overflow = await RecentlyViewedItemModel.find({ user: userId })
      .sort({ viewedAt: -1 })
      .skip(maxItems)
      .select('_id')
      .lean<Array<{ _id: mongoose.Types.ObjectId }>>()
      .exec();

    if (overflow.length > 0) {
      await RecentlyViewedItemModel.deleteMany({
        _id: { $in: overflow.map((doc) => doc._id) },
      }).exec();
    }
  }
}

export const recentlyViewedRepository = new RecentlyViewedRepository();
