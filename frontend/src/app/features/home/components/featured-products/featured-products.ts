import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mapApiProductToCardItem, type ApiProduct } from '../../../../core/models/catalog.model';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';

@Component({
  selector: 'app-featured-products',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './featured-products.html',
  styleUrl: './featured-products.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeaturedProducts {
  public readonly apiProducts = input<readonly ApiProduct[]>([]);

  protected readonly products = computed(() =>
    this.apiProducts().map((product) => mapApiProductToCardItem(product)),
  );
}
