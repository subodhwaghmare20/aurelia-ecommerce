import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ApiBrand } from '../../../../core/models/catalog.model';
import type { SearchFacetItem } from '../../models/search.model';

@Component({
  selector: 'app-brand-filter',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './brand-filter.html',
  styleUrl: './brand-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandFilter {
  public readonly brands = input<readonly ApiBrand[]>([]);
  public readonly facetCounts = input<readonly SearchFacetItem[]>([]);
  public readonly selectedSlugs = input<readonly string[]>([]);

  public readonly selectionChanged = output<readonly string[]>();

  protected readonly brandSearch = signal('');

  protected readonly mergedBrands = computed(() => {
    const counts = new Map<string, number>();
    for (const f of this.facetCounts()) {
      counts.set(f.slug, f.count);
    }

    const baseList =
      this.facetCounts().length > 0 && this.brands().length === 0
        ? this.facetCounts().map((f) => ({ name: f.name, slug: f.slug, count: f.count }))
        : this.brands().map((b) => ({
            name: b.name,
            slug: b.slug,
            count: counts.get(b.slug) ?? 0,
          }));

    const term = this.brandSearch().trim().toLowerCase();
    return baseList
      .filter((item) => (!term ? true : item.name.toLowerCase().includes(term)))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  protected isSelected(slug: string): boolean {
    return this.selectedSlugs().includes(slug);
  }

  protected toggleBrand(slug: string): void {
    const current = this.selectedSlugs();
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    this.selectionChanged.emit(next);
  }
}
