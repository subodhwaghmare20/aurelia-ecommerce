import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { ApiBrand, ApiCategory } from '../../../../core/models/catalog.model';
import type { SearchFacetsData, SearchFilterState } from '../../models/search.model';
import { AttributeFilter } from '../attribute-filter/attribute-filter';
import { BrandFilter } from '../brand-filter/brand-filter';
import { CategoryFilter } from '../category-filter/category-filter';
import { PriceFilter, type PriceRangeSelection } from '../price-filter/price-filter';
import { RatingFilter } from '../rating-filter/rating-filter';

@Component({
  selector: 'app-filter-sidebar',
  standalone: true,
  imports: [CategoryFilter, BrandFilter, PriceFilter, RatingFilter, AttributeFilter],
  templateUrl: './filter-sidebar.html',
  styleUrl: './filter-sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterSidebar {
  public readonly categoryTree = input<readonly ApiCategory[]>([]);
  public readonly brands = input<readonly ApiBrand[]>([]);
  public readonly facets = input.required<SearchFacetsData>();
  public readonly state = input.required<SearchFilterState>();

  public readonly categoriesChanged = output<readonly string[]>();
  public readonly brandsChanged = output<readonly string[]>();
  public readonly priceChanged = output<PriceRangeSelection>();
  public readonly ratingChanged = output<number | undefined>();
  public readonly discountChanged = output<number | undefined>();
  public readonly includeOutOfStockChanged = output<boolean>();
  public readonly attributeToggled = output<{ key: string; value: string }>();
  public readonly clearAll = output<void>();
}
