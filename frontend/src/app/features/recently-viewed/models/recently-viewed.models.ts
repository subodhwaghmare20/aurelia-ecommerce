import type { ApiProduct } from '../../../core/models/catalog.model';
import type { ProductItem } from '../../../shared/models/product.model';

export interface RecentlyViewedEntry {
  readonly id: string;
  readonly productId: string;
  readonly viewedAt: string;
  readonly product: ApiProduct;
}

export interface RecentlyViewedResponseData {
  readonly items: readonly RecentlyViewedEntry[];
  readonly totalCount: number;
}

export interface GuestRecentlyViewedSnapshot {
  readonly productId: string;
  readonly viewedAt: string;
  readonly card: ProductItem;
  readonly apiProduct: ApiProduct;
}
