import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { PublicProductDto } from '../../../modules/products/types/product.types';
import { ApiError } from '../../../utils/api-error.util';
import { buildPaginationMeta, type PaginationMeta } from '../../../utils/pagination.util';
import { WishlistRepository } from '../repositories/wishlist.repository';

export interface WishlistEntryDto {
  readonly id: string;
  readonly productId: string;
  readonly addedAt: string;
  readonly isAvailable: boolean;
  readonly unavailableReason: string | null;
  readonly product: PublicProductDto | null;
}

export interface WishlistPageDto {
  readonly items: readonly WishlistEntryDto[];
  readonly pagination: PaginationMeta;
  readonly productIds: readonly string[];
  readonly totalCount: number;
}

export class WishlistService {
  constructor(private readonly repository: WishlistRepository = new WishlistRepository()) {}

  public async getWishlist(userId: string, page: number, limit: number): Promise<WishlistPageDto> {
    const [{ items, totalItems }, productIds] = await Promise.all([
      this.repository.findPaginatedByUser(userId, page, limit),
      this.repository.getAllProductIdsForUser(userId),
    ]);

    const productObjectIds = items.map((entry) => entry.product);
    const productMap = await this.repository.findPublicProductsByIds(productObjectIds);

    const mappedItems: WishlistEntryDto[] = items.map((entry) => {
      const pid = entry.product.toString();
      const product = productMap.get(pid) ?? null;
      return {
        id: entry._id.toString(),
        productId: pid,
        addedAt: entry.addedAt.toISOString(),
        isAvailable: product !== null,
        unavailableReason:
          product === null
            ? 'This product has been discontinued or removed from the catalog.'
            : null,
        product,
      };
    });

    return {
      items: mappedItems,
      pagination: buildPaginationMeta(page, limit, totalItems),
      productIds,
      totalCount: totalItems,
    };
  }

  public async addToWishlist(userId: string, productId: string) {
    if (!mongoose.isValidObjectId(productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }

    const product = await this.repository.findEligiblePublicProduct(productId);
    if (!product) {
      throw new ApiError(
        HTTP_STATUS.NOT_FOUND,
        'Product not found or is currently unavailable for wishlist inclusion',
      );
    }

    const { item, created } = await this.repository.upsertWishlistItem(userId, productId);
    const productIds = await this.repository.getAllProductIdsForUser(userId);

    return {
      item: {
        id: item._id.toString(),
        productId,
        addedAt: item.addedAt.toISOString(),
        isAvailable: true,
        unavailableReason: null,
        product,
      } satisfies WishlistEntryDto,
      added: created,
      productIds,
      totalCount: productIds.length,
    };
  }

  public async removeFromWishlist(userId: string, productId: string) {
    if (!mongoose.isValidObjectId(productId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid product identifier');
    }

    const removed = await this.repository.deleteOneForUser(userId, productId);
    const productIds = await this.repository.getAllProductIdsForUser(userId);

    return {
      removed,
      productId,
      productIds,
      totalCount: productIds.length,
    };
  }

  public async clearWishlist(userId: string) {
    const clearedCount = await this.repository.clearForUser(userId);
    return {
      clearedCount,
      productIds: [] as readonly string[],
      totalCount: 0,
    };
  }
}

export const wishlistService = new WishlistService();
