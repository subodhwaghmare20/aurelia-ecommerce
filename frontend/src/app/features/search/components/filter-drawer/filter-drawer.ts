import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import type { ApiBrand, ApiCategory } from '../../../../core/models/catalog.model';
import { PlatformService } from '../../../../core/services/platform.service';
import type { SearchFacetsData, SearchFilterState } from '../../models/search.model';
import { FilterSidebar } from '../filter-sidebar/filter-sidebar';
import type { PriceRangeSelection } from '../price-filter/price-filter';

@Component({
  selector: 'app-filter-drawer',
  standalone: true,
  imports: [FilterSidebar],
  templateUrl: './filter-drawer.html',
  styleUrl: './filter-drawer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterDrawer {
  private readonly document = inject(DOCUMENT);
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly isOpen = input<boolean>(false);
  public readonly categoryTree = input<readonly ApiCategory[]>([]);
  public readonly brands = input<readonly ApiBrand[]>([]);
  public readonly facets = input.required<SearchFacetsData>();
  public readonly state = input.required<SearchFilterState>();
  public readonly activeFilterCount = input<number>(0);

  public readonly closeDrawer = output<void>();
  public readonly categoriesChanged = output<readonly string[]>();
  public readonly brandsChanged = output<readonly string[]>();
  public readonly priceChanged = output<PriceRangeSelection>();
  public readonly ratingChanged = output<number | undefined>();
  public readonly discountChanged = output<number | undefined>();
  public readonly includeOutOfStockChanged = output<boolean>();
  public readonly attributeToggled = output<{ key: string; value: string }>();
  public readonly clearAll = output<void>();

  constructor() {
    effect(() => {
      if (!this.platformService.isBrowser) {
        return;
      }
      const body = this.document.body;
      if (body) {
        body.style.overflow = this.isOpen() ? 'hidden' : '';
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.platformService.isBrowser && this.document.body) {
        this.document.body.style.overflow = '';
      }
    });
  }
}
