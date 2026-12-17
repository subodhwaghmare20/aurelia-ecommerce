import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mapApiProductToCardItem, type ApiProduct } from '../../../../core/models/catalog.model';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';

@Component({
  selector: 'app-related-products',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './related-products.html',
  styleUrl: './related-products.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelatedProducts {
  public readonly apiProducts = input<readonly ApiProduct[]>([]);
  public readonly categorySlug = input<string>();

  protected readonly cards = computed(() =>
    this.apiProducts().map((product) => mapApiProductToCardItem(product)),
  );
}
