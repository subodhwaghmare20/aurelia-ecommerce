import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mapApiProductToCardItem, type ApiProduct } from '../../../../core/models/catalog.model';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';

@Component({
  selector: 'app-trending-products',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './trending-products.html',
  styleUrl: './trending-products.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrendingProducts {
  public readonly apiProducts = input<readonly ApiProduct[]>([]);

  protected readonly products = computed(() =>
    this.apiProducts().map((product) => mapApiProductToCardItem(product)),
  );
}
