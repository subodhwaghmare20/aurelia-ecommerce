import type { ApiProduct, PaginationMeta } from '../../../core/models/catalog.model';

export interface WishlistItemEntry {
  readonly id: string;
  readonly productId: string;
  readonly addedAt: string;
  readonly isAvailable: boolean;
  readonly unavailableReason: string | null;
  readonly product: ApiProduct | null;
}

export interface WishlistPageData {
  readonly items: readonly WishlistItemEntry[];
  readonly pagination: PaginationMeta;
  readonly productIds: readonly string[];
  readonly totalCount: number;
}

export interface WishlistMutationData {
  readonly productIds: readonly string[];
  readonly totalCount: number;
  readonly added?: boolean;
  readonly removed?: boolean;
  readonly clearedCount?: number;
  readonly item?: WishlistItemEntry;
}
