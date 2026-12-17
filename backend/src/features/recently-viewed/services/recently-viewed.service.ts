import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import { ApiError } from '../../../utils/api-error.util';
import { RecentlyViewedRepository } from '../repositories/recently-viewed.repository';
import type { MergeHistoryEntry } from '../validators/recently-viewed.validator';

export interface RecentlyViewedEntryDto {
  readonly id: string;
  readonly productId: string;
  readonly viewedAt: string;
  readonly product: PublicProductDto;
}

export class RecentlyViewedService {
  constructor(
    private readonly repository: RecentlyViewedRepository = new RecentlyViewedRepository(),
  ) {}

  public async getRecentlyViewed(
    userId: string,
    limit: number,
    excludeProductId: string | null = null,
  ): Promise<{
    readonly items: readonly RecentlyViewedEntryDto[];
    readonly totalCount: number;
  }> {
    const records = await this.repository.listRecentByUser(userId, limit, excludeProductId);
    const productIds = records.map((r) => r.product.toString());
    const productMap = await this.repository.findPublishedProductsByIds(productIds);

    // Automatically exclude deleted, archived, or unpublished products from public results
    const items: RecentlyViewedEntryDto[] = [];
    for (const record of records) {
      const product = productMap.get(record.product.toString());
      if (product) {
        items.push({
          id: record._id.toString(),
          productId: product.id,
          viewedAt: record.viewedAt.toISOString(),
          product,
        });
      }
    }

    return {
      items,
      totalCount: items.length,
    };
  }

  public async recordView(userId: string, productId: string): Promise<void> {
    if (!mongoose.isValidObjectId(productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }

    const product = await this.repository.findPublishedProductById(productId);
    if (!product) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Product not found or is unpublished');
    }

    await this.repository.upsertVisit(userId, productId, new Date());
  }

  public async mergeGuestHistory(userId: string, entries: readonly MergeHistoryEntry[]) {
    if (entries.length === 0) {
      const current = await this.getRecentlyViewed(userId, 20);
      return { mergedCount: 0, ...current };
    }

    const productMap = await this.repository.findPublishedProductsByIds(
      entries.map((e) => e.productId),
    );
    const validEntries = entries.filter((e) => productMap.has(e.productId));

    const mergedCount = await this.repository.bulkMergeVisits(userId, validEntries);
    const updated = await this.getRecentlyViewed(userId, 20);

    return {
      mergedCount,
      ...updated,
    };
  }

  public async removeItem(
    userId: string,
    productId: string,
  ): Promise<{ readonly removed: boolean }> {
    if (!mongoose.isValidObjectId(productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }
    const removed = await this.repository.deleteOneForUser(userId, productId);
    return { removed };
  }

  public async clearAll(userId: string): Promise<{ readonly clearedCount: number }> {
    const clearedCount = await this.repository.clearForUser(userId);
    return { clearedCount };
  }
}

export const recentlyViewedService = new RecentlyViewedService();
