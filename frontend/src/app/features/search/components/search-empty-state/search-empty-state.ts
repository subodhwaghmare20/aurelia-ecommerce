import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiCategory } from '../../../../core/models/catalog.model';

@Component({
  selector: 'app-search-empty-state',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './search-empty-state.html',
  styleUrl: './search-empty-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchEmptyState {
  public readonly query = input<string>('');
  public readonly popularCategories = input<readonly ApiCategory[]>([]);

  public readonly clearFilters = output<void>();
  public readonly quickSearch = output<string>();

  protected readonly tips = [
    'Check your spelling or try more general keywords (for example, "headphones" or "laptop").',
    'Remove one or more active price, brand, or attribute filters.',
    'Browse one of our popular categories below.',
  ] as const;

  protected readonly suggestedQueries = ['Headphones', 'Laptop', 'Samsung', 'Espresso'] as const;
}
