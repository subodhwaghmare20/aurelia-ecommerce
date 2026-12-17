import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import type { AutocompleteOption, SearchSuggestionsData } from '../../models/search.model';
import { SearchService } from '../../services/search.service';
import { SearchAutocomplete } from '../search-autocomplete/search-autocomplete';

@Component({
  selector: 'app-search-bar',
  standalone: true,
  imports: [ReactiveFormsModule, SearchAutocomplete],
  templateUrl: './search-bar.html',
  styleUrl: './search-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchBar {
  private readonly searchService = inject(SearchService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly isFocused = signal(false);
  protected readonly isLoading = signal(false);
  protected readonly activeIndex = signal(-1);
  protected readonly currentQuery = signal('');
  protected readonly recentSearches = signal<readonly string[]>([]);
  protected readonly suggestionsData = signal<SearchSuggestionsData | null>(null);

  protected readonly hasQuery = computed(() => this.currentQuery().trim().length > 0);

  protected readonly options = computed<readonly AutocompleteOption[]>(() => {
    const q = this.currentQuery().trim();
    const data = this.suggestionsData();
    const items: AutocompleteOption[] = [];

    if (!q) {
      for (const term of this.recentSearches()) {
        items.push({
          id: `rec-${term}`,
          kind: 'recent',
          label: term,
          route: '/search',
          queryParams: { q: term },
          subtitle: 'Recent search',
        });
      }
    }

    if (data) {
      for (const prod of data.products) {
        items.push({
          id: `prod-${prod.id}`,
          kind: 'product',
          label: prod.name,
          route: `/products/${prod.slug}`,
          subtitle: prod.brandName,
          price: prod.sellingPrice,
          thumbnailUrl: prod.thumbnailUrl,
          slug: prod.slug,
        });
      }

      for (const cat of data.categories) {
        items.push({
          id: `cat-${cat.id}`,
          kind: 'category',
          label: cat.name,
          route: `/products/category/${cat.slug}`,
          subtitle: 'Browse category',
        });
      }

      for (const pop of data.popularSearches) {
        items.push({
          id: `pop-${pop}`,
          kind: 'popular',
          label: pop,
          route: '/search',
          queryParams: { q: pop },
          subtitle: 'Popular search',
        });
      }
    }

    return items;
  });

  constructor() {
    afterNextRender(() => {
      this.recentSearches.set(this.searchService.getRecentSearches());
    });

    this.searchControl.valueChanges
      .pipe(
        tap((val) => {
          this.currentQuery.set(val);
          this.activeIndex.set(-1);
          if (this.isFocused()) {
            this.isLoading.set(true);
          }
        }),
        debounceTime(280),
        distinctUntilChanged(),
        switchMap((term) =>
          this.searchService.getSuggestions(term).pipe(
            catchError(() =>
              of<SearchSuggestionsData>({
                query: term,
                products: [],
                categories: [],
                popularSearches: [],
              }),
            ),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        this.suggestionsData.set(data);
        this.isLoading.set(false);
      });
  }

  protected onFocus(): void {
    this.isFocused.set(true);
    if (!this.suggestionsData()) {
      this.isLoading.set(true);
      this.searchService
        .getSuggestions(this.searchControl.value)
        .pipe(
          catchError(() => of(null)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((data) => {
          if (data) {
            this.suggestionsData.set(data);
          }
          this.isLoading.set(false);
        });
    }
  }

  protected closeDropdown(): void {
    this.isFocused.set(false);
    this.activeIndex.set(-1);
  }

  protected clearInput(): void {
    this.searchControl.setValue('');
    this.currentQuery.set('');
    this.activeIndex.set(-1);
    this.isFocused.set(true);
  }

  protected onClearRecent(): void {
    this.searchService.clearRecentSearches();
    this.recentSearches.set([]);
  }

  protected onKeyDown(event: KeyboardEvent): void {
    const list = this.options();
    if (event.key === 'Escape') {
      this.closeDropdown();
      return;
    }

    if (!this.isFocused() || list.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update((idx) => (idx + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update((idx) => (idx <= 0 ? list.length - 1 : idx - 1));
    } else if (event.key === 'Enter' && this.activeIndex() >= 0) {
      event.preventDefault();
      const selected = list[this.activeIndex()];
      if (selected) {
        this.selectOption(selected);
      }
    }
  }

  protected selectOption(option: AutocompleteOption): void {
    this.closeDropdown();
    if (option.kind === 'product' && option.slug) {
      this.searchService.recordProductClick(this.currentQuery(), option.slug);
    }
    if (option.kind === 'recent' || option.kind === 'popular') {
      this.searchControl.setValue(option.label, { emitEvent: false });
      this.currentQuery.set(option.label);
      this.recentSearches.set(this.searchService.saveRecentSearch(option.label));
    }

    void this.router.navigate([option.route], {
      queryParams: option.queryParams,
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const q = this.searchControl.value.replace(/\s+/g, ' ').trim();
    this.closeDropdown();

    if (!q) {
      void this.router.navigate(['/search']);
      return;
    }

    this.recentSearches.set(this.searchService.saveRecentSearch(q));
    void this.router.navigate(['/search'], { queryParams: { q } });
  }
}
