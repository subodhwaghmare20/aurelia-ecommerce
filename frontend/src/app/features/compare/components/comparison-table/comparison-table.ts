import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ApiProduct } from '../../../../core/models/catalog.model';
import type { ComparisonResponseData } from '../../models/comparison.models';
import { ComparisonProductCard } from '../comparison-product-card/comparison-product-card';

interface CoreAttributeRow {
  readonly key: string;
  readonly label: string;
  readonly values: readonly {
    readonly productId: string;
    readonly display: string;
    readonly missing: boolean;
  }[];
  readonly hasDifference: boolean;
}

@Component({
  selector: 'app-comparison-table',
  standalone: true,
  imports: [ComparisonProductCard],
  templateUrl: './comparison-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonTable {
  public readonly data = input.required<ComparisonResponseData>();
  public readonly highlightDifferences = input<boolean>(true);
  public readonly showDifferencesOnly = input<boolean>(false);

  public readonly removeClicked = output<ApiProduct>();

  protected readonly coreRows = computed<readonly CoreAttributeRow[]>(() => {
    const products = this.data().products;
    const rows: CoreAttributeRow[] = [
      this.buildRow('brand', 'Brand', products, (p) => p.brand?.name ?? null),
      this.buildRow('price', 'Selling Price', products, (p) =>
        this.formatPrice(p.pricing.sellingPrice, p.pricing.currency),
      ),
      this.buildRow('originalPrice', 'Original Price', products, (p) =>
        p.pricing.originalPrice
          ? this.formatPrice(p.pricing.originalPrice, p.pricing.currency)
          : null,
      ),
      this.buildRow('discount', 'Discount', products, (p) =>
        p.pricing.discountPercentage > 0 ? `${p.pricing.discountPercentage}% OFF` : 'None',
      ),
      this.buildRow('availability', 'Availability', products, (p) =>
        this.formatAvailability(p.availability),
      ),
      this.buildRow('rating', 'Customer Rating', products, (p) =>
        p.rating.count > 0
          ? `${p.rating.average.toFixed(1)} / 5 (${p.rating.count})`
          : 'No ratings yet',
      ),
      this.buildRow('warranty', 'Warranty', products, (p) => p.warrantyDetails || null),
    ];

    return this.showDifferencesOnly() ? rows.filter((r) => r.hasDifference) : rows;
  });

  protected readonly filteredSpecRows = computed(() => {
    const rows = this.data().specificationRows;
    return this.showDifferencesOnly() ? rows.filter((r) => r.hasDifference) : rows;
  });

  protected readonly hasAnyVisibleRows = computed(
    () => this.coreRows().length > 0 || this.filteredSpecRows().length > 0,
  );

  private buildRow(
    key: string,
    label: string,
    products: readonly ApiProduct[],
    extractor: (product: ApiProduct) => string | null,
  ): CoreAttributeRow {
    const values = products.map((product) => {
      const raw = extractor(product);
      const missing = !raw || raw.trim().length === 0;
      return {
        productId: product.id,
        display: missing ? 'Not specified' : raw,
        missing,
      };
    });

    const normalizedSet = new Set(values.map((v) => v.display.toLowerCase()));
    return {
      key,
      label,
      values,
      hasDifference: normalizedSet.size > 1,
    };
  }

  private formatPrice(amount: number, currency: string): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  }

  private formatAvailability(availability: string): string {
    if (availability === 'in_stock') {
      return 'In Stock';
    }
    if (availability === 'low_stock') {
      return 'Low Stock';
    }
    return 'Out of Stock';
  }
}
