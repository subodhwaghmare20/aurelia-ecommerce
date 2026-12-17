import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ProductOfferSummary } from '../../../promotions/models/promotion.models';
import type { ProductOfferItem } from '../../models/product-details.model';

@Component({
  selector: 'app-product-offers',
  standalone: true,
  templateUrl: './product-offers.html',
  styleUrl: './product-offers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductOffers {
  public readonly discountPercentage = input<number>(0);
  public readonly freeShippingEligible = input<boolean>(true);
  public readonly badge = input<string | null>(null);
  public readonly activeOffers = input<readonly ProductOfferSummary[]>([]);

  protected readonly offers = computed<readonly ProductOfferItem[]>(() => {
    const items: ProductOfferItem[] = [];

    for (const promo of this.activeOffers()) {
      items.push({
        id: `promo-${promo.id}`,
        title: promo.badgeText ? `${promo.badgeText} — ${promo.title}` : promo.title,
        description: promo.description,
        isDemo: false,
      });
    }

    if (this.discountPercentage() > 0) {
      items.push({
        id: 'off-discount',
        title: `${this.discountPercentage()}% Instant Catalogue Savings`,
        description: 'Applied directly to the listed selling price.',
        isDemo: false,
      });
    }

    if (this.freeShippingEligible()) {
      items.push({
        id: 'off-ship',
        title: 'Free Standard Delivery',
        description: 'Eligible for complimentary pan-India shipping.',
        isDemo: false,
      });
    }

    return items;
  });
}
