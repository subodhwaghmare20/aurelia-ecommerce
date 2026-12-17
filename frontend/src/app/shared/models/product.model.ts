export type ProductAvailability = 'In Stock' | 'Limited Stock' | 'Out of Stock';

export type ProductBadgeTone = 'deal' | 'featured' | 'trending' | 'bestseller';

export interface ProductItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly brand: string;
  readonly image: string;
  readonly currentPrice: number;
  readonly originalPrice?: number;
  readonly discountPercentage?: number;
  readonly rating: number;
  readonly reviewCount: number;
  readonly badge?: string;
  readonly promoOfferLabel?: string;
  readonly badgeTone?: ProductBadgeTone;
  readonly availability: ProductAvailability;
  readonly category: string;
}
