import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mapApiProductToCardItem, type ApiProduct } from '../../../../core/models/catalog.model';
import { ProductCard } from '../../../../shared/components/product-card/product-card';

@Component({
  selector: 'app-product-grid',
  standalone: true,
  imports: [ProductCard],
  templateUrl: './product-grid.html',
  styleUrl: './product-grid.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductGrid {
  public readonly products = input.required<readonly ApiProduct[]>();

  protected readonly cardItems = computed(() =>
    this.products().map((product) => mapApiProductToCardItem(product)),
  );
}
