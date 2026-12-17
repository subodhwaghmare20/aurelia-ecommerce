import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { PaginationMeta } from '../../../../core/models/catalog.model';

@Component({
  selector: 'app-catalog-pagination',
  standalone: true,
  templateUrl: './catalog-pagination.html',
  styleUrl: './catalog-pagination.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPagination {
  public readonly pagination = input.required<PaginationMeta>();
  public readonly pageChanged = output<number>();

  protected readonly pageNumbers = computed(() => {
    const total = this.pagination().totalPages;
    return Array.from({ length: total }, (_, index) => index + 1);
  });

  protected goToPage(page: number): void {
    const p = this.pagination();
    if (page < 1 || page > p.totalPages || page === p.currentPage) {
      return;
    }
    this.pageChanged.emit(page);
  }
}
