import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ApiCategory } from '../../../../core/models/catalog.model';
import type { SearchFacetItem } from '../../models/search.model';

@Component({
  selector: 'app-category-filter',
  standalone: true,
  templateUrl: './category-filter.html',
  styleUrl: './category-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryFilter {
  public readonly categoryTree = input<readonly ApiCategory[]>([]);
  public readonly facetCounts = input<readonly SearchFacetItem[]>([]);
  public readonly selectedSlugs = input<readonly string[]>([]);

  public readonly selectionChanged = output<readonly string[]>();

  protected readonly countBySlug = computed(() => {
    const map = new Map<string, number>();
    for (const item of this.facetCounts()) {
      map.set(item.slug, item.count);
    }
    return map;
  });

  protected isSelected(slug: string): boolean {
    return this.selectedSlugs().includes(slug);
  }

  protected toggleSlug(slug: string): void {
    const current = this.selectedSlugs();
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    this.selectionChanged.emit(next);
  }
}
