import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { SearchSortOption } from '../../models/search.model';

interface SortChoice {
  readonly value: SearchSortOption;
  readonly label: string;
}

@Component({
  selector: 'app-sort-dropdown',
  standalone: true,
  templateUrl: './sort-dropdown.html',
  styleUrl: './sort-dropdown.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SortDropdown {
  public readonly currentSort = input<SearchSortOption>('relevance');
  public readonly sortChanged = output<SearchSortOption>();

  protected readonly sortOptions: readonly SortChoice[] = [
    { value: 'relevance', label: 'Relevance' },
    { value: 'price_asc', label: 'Price: Low to High' },
    { value: 'price_desc', label: 'Price: High to Low' },
    { value: 'newest', label: 'Newest First' },
    { value: 'oldest', label: 'Oldest First' },
    { value: 'rating', label: 'Highest Rated' },
    { value: 'popularity', label: 'Most Popular' },
    { value: 'discount', label: 'Biggest Discount' },
    { value: 'best_selling', label: 'Best Selling' },
  ];

  protected onSelect(event: Event): void {
    const val = (event.target as HTMLSelectElement).value as SearchSortOption;
    this.sortChanged.emit(val);
  }
}
