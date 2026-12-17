import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { PaginationMeta, ProductSortOption } from '../../../../core/models/catalog.model';

interface SortChoice {
  readonly value: ProductSortOption;
  readonly label: string;
}

@Component({
  selector: 'app-catalog-toolbar',
  standalone: true,
  templateUrl: './catalog-toolbar.html',
  styleUrl: './catalog-toolbar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogToolbar {
  public readonly pagination = input.required<PaginationMeta>();
  public readonly currentSort = input<ProductSortOption>('popularity');
  public readonly activeFilterCount = input<number>(0);

  public readonly sortChanged = output<ProductSortOption>();
  public readonly openMobileFilters = output<void>();

  protected readonly sortOptions: readonly SortChoice[] = [
    { value: 'popularity', label: 'Popularity' },
    { value: 'price_asc', label: 'Price: Low to High' },
    { value: 'price_desc', label: 'Price: High to Low' },
    { value: 'newest', label: 'Newest First' },
    { value: 'rating', label: 'Highest Rated' },
    { value: 'oldest', label: 'Oldest First' },
  ];

  protected readonly countSummary = computed(() => {
    const p = this.pagination();
    if (p.totalProducts === 0) {
      return '0 products';
    }
    const start = (p.currentPage - 1) * p.limit + 1;
    const end = Math.min(p.currentPage * p.limit, p.totalProducts);
    return `Showing ${start}–${end} of ${p.totalProducts} products`;
  });

  protected onSortSelect(event: Event): void {
    const target = event.target as HTMLSelectElement;
    this.sortChanged.emit(target.value as ProductSortOption);
  }
}
