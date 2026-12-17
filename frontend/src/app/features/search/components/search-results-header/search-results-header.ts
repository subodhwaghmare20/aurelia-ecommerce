import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SearchSortOption, SearchSuggestionCategory } from '../../models/search.model';
import { SortDropdown } from '../sort-dropdown/sort-dropdown';

@Component({
  selector: 'app-search-results-header',
  standalone: true,
  imports: [RouterLink, SortDropdown],
  templateUrl: './search-results-header.html',
  styleUrl: './search-results-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchResultsHeader {
  public readonly query = input<string>('');
  public readonly totalCount = input<number>(0);
  public readonly currentSort = input<SearchSortOption>('relevance');
  public readonly activeFilterCount = input<number>(0);
  public readonly relatedCategories = input<readonly SearchSuggestionCategory[]>([]);

  public readonly sortChanged = output<SearchSortOption>();
  public readonly openMobileFilters = output<void>();
}
