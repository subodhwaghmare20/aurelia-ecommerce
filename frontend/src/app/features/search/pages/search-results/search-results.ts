import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type ParamMap, Router } from '@angular/router';
import { catchError, combineLatest, defer, of, startWith, Subject, switchMap } from 'rxjs';
import type {
  ApiBrand,
  ApiCategory,
  ProductAvailabilityFilter,
} from '../../../../core/models/catalog.model';
import { BrandService } from '../../../../core/services/brand.service';
import { CategoryService } from '../../../../core/services/category.service';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import {
  Breadcrumb,
  type BreadcrumbItem,
} from '../../../../shared/components/breadcrumb/breadcrumb';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { ProductGridSkeleton } from '../../../../shared/components/product-grid-skeleton/product-grid-skeleton';
import { CatalogPagination } from '../../../catalog/components/catalog-pagination/catalog-pagination';
import { ProductGrid } from '../../../catalog/components/product-grid/product-grid';
import {
  ActiveFilterChips,
  type ActiveFilterChip,
} from '../../components/active-filter-chips/active-filter-chips';
import { FilterDrawer } from '../../components/filter-drawer/filter-drawer';
import { FilterSidebar } from '../../components/filter-sidebar/filter-sidebar';
import type { PriceRangeSelection } from '../../components/price-filter/price-filter';
import { SearchEmptyState } from '../../components/search-empty-state/search-empty-state';
import { SearchResultsHeader } from '../../components/search-results-header/search-results-header';
import type {
  SearchFacetsData,
  SearchFilterState,
  SearchResponseData,
  SearchSortOption,
} from '../../models/search.model';
import { SearchService } from '../../services/search.service';

const DEFAULT_LIMIT = 12;

const VALID_SORT_OPTIONS = new Set<SearchSortOption>([
  'relevance',
  'price_asc',
  'price_desc',
  'newest',
  'oldest',
  'rating',
  'popularity',
  'discount',
  'best_selling',
]);

const VALID_AVAILABILITY = new Set<ProductAvailabilityFilter>([
  'in_stock',
  'limited_stock',
  'out_of_stock',
]);

const EMPTY_FACETS: SearchFacetsData = {
  categories: [],
  brands: [],
  priceRange: { min: 0, max: 0 },
  attributes: [],
};

@Component({
  selector: 'app-search-results-page',
  standalone: true,
  imports: [
    Breadcrumb,
    ErrorState,
    ProductGridSkeleton,
    ProductGrid,
    CatalogPagination,
    SearchResultsHeader,
    ActiveFilterChips,
    FilterSidebar,
    FilterDrawer,
    SearchEmptyState,
  ],
  templateUrl: './search-results.html',
  styleUrl: './search-results.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchResultsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly searchService = inject(SearchService);
  private readonly categoryService = inject(CategoryService);
  private readonly brandService = inject(BrandService);
  private readonly seoService = inject(SeoService);
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly retryTrigger$ = new Subject<void>();

  protected readonly loading = signal<boolean>(true);
  protected readonly error = signal<string | null>(null);
  protected readonly results = signal<SearchResponseData | null>(null);
  protected readonly mobileDrawerOpen = signal<boolean>(false);
  protected readonly categoryTree = signal<readonly ApiCategory[]>([]);
  protected readonly brands = signal<readonly ApiBrand[]>([]);
  protected readonly filterState = signal<SearchFilterState>({
    q: '',
    page: 1,
    limit: DEFAULT_LIMIT,
    sort: 'relevance',
    categories: [],
    brands: [],
    attributes: {},
  });

  protected readonly facets = computed<SearchFacetsData>(
    () => this.results()?.facets ?? EMPTY_FACETS,
  );

  protected readonly popularCategories = computed<readonly ApiCategory[]>(() =>
    this.categoryTree().slice(0, 6),
  );

  protected readonly activeFilterCount = computed<number>(() => {
    const s = this.filterState();
    let count = s.categories.length + s.brands.length + Object.keys(s.attributes).length;
    if (s.minPrice !== undefined || s.maxPrice !== undefined) count += 1;
    if (s.minRating !== undefined) count += 1;
    if (s.minDiscount !== undefined) count += 1;
    if (s.availability || s.includeOutOfStock) count += 1;
    return count;
  });

  protected readonly breadcrumbs = computed<readonly BreadcrumbItem[]>(() => {
    const q = this.filterState().q;
    return [
      { label: 'Home', route: '/' },
      { label: 'Products', route: '/products' },
      { label: q ? `Search: ${q}` : 'Search' },
    ];
  });

  constructor() {
    this.categoryService
      .getCategoryTree()
      .pipe(
        catchError(() => of([] as readonly ApiCategory[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tree) => this.categoryTree.set(tree));

    this.brandService
      .getBrands()
      .pipe(
        catchError(() => of([] as readonly ApiBrand[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((brandList) => this.brands.set(brandList));

    combineLatest([this.route.queryParamMap, this.retryTrigger$.pipe(startWith(undefined))])
      .pipe(
        switchMap(([queryParams]) =>
          defer(() => {
            const parsed = this.parseQueryParams(queryParams);
            this.filterState.set(parsed);
            this.updateSeo(parsed);
            this.loading.set(true);
            this.error.set(null);

            return this.searchService.search(parsed).pipe(
              catchError(() => {
                this.error.set('Unable to complete your search right now. Please try again.');
                return of(null);
              }),
            );
          }),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        if (data) {
          this.results.set(data);
          this.error.set(null);
        }
        this.loading.set(false);
      });
  }

  protected retry(): void {
    this.retryTrigger$.next();
  }

  protected onSortChange(sort: SearchSortOption): void {
    this.updateQueryState({ sort });
  }

  protected onPageChange(page: number): void {
    this.updateQueryState({ page }, false);
    if (this.platformService.isBrowser) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  protected onCategoriesChange(categories: readonly string[]): void {
    this.updateQueryState({ categories });
  }

  protected onBrandsChange(brands: readonly string[]): void {
    this.updateQueryState({ brands });
  }

  protected onPriceChange(range: PriceRangeSelection): void {
    this.updateQueryState({ minPrice: range.minPrice, maxPrice: range.maxPrice });
  }

  protected onRatingChange(minRating: number | undefined): void {
    this.updateQueryState({ minRating });
  }

  protected onDiscountChange(minDiscount: number | undefined): void {
    this.updateQueryState({ minDiscount });
  }

  protected onIncludeOutOfStockChange(includeOutOfStock: boolean): void {
    this.updateQueryState({
      includeOutOfStock: includeOutOfStock ? true : undefined,
      availability: undefined,
    });
  }

  protected onAttributeToggle(event: { key: string; value: string }): void {
    const current = { ...this.filterState().attributes };
    if (current[event.key] === event.value) {
      delete current[event.key];
    } else {
      current[event.key] = event.value;
    }
    this.updateQueryState({ attributes: current });
  }

  protected onChipRemoved(chip: ActiveFilterChip): void {
    const state = this.filterState();
    switch (chip.kind) {
      case 'q':
        this.updateQueryState({ q: '' });
        break;
      case 'category':
        this.updateQueryState({
          categories: state.categories.filter((c) => c !== chip.value),
        });
        break;
      case 'brand':
        this.updateQueryState({
          brands: state.brands.filter((b) => b !== chip.value),
        });
        break;
      case 'price':
        this.updateQueryState({ minPrice: undefined, maxPrice: undefined });
        break;
      case 'rating':
        this.updateQueryState({ minRating: undefined });
        break;
      case 'discount':
        this.updateQueryState({ minDiscount: undefined });
        break;
      case 'availability':
        this.updateQueryState({ availability: undefined, includeOutOfStock: undefined });
        break;
      case 'attr':
        if (chip.value) {
          const nextAttrs = { ...state.attributes };
          delete nextAttrs[chip.value];
          this.updateQueryState({ attributes: nextAttrs });
        }
        break;
    }
  }

  protected onClearAllFilters(): void {
    const keepQuery = this.activeFilterCount() > 0 ? this.filterState().q : '';
    this.updateQueryState({
      q: keepQuery,
      categories: [],
      brands: [],
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      minDiscount: undefined,
      availability: undefined,
      includeOutOfStock: undefined,
      attributes: {},
      sort: keepQuery ? 'relevance' : 'popularity',
    });
  }

  protected onQuickSearch(term: string): void {
    this.updateQueryState({
      q: term,
      categories: [],
      brands: [],
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      minDiscount: undefined,
      availability: undefined,
      includeOutOfStock: undefined,
      attributes: {},
      sort: 'relevance',
    });
  }

  private updateQueryState(patch: Partial<SearchFilterState>, resetPage = true): void {
    const current = this.filterState();
    const next: SearchFilterState = {
      ...current,
      ...patch,
      page: resetPage ? 1 : (patch.page ?? current.page),
    };

    const queryParams: Record<string, string | null> = {};
    queryParams['q'] = next.q ? next.q : null;
    queryParams['category'] = next.categories.length > 0 ? next.categories.join(',') : null;
    queryParams['brand'] = next.brands.length > 0 ? next.brands.join(',') : null;
    queryParams['minPrice'] = next.minPrice !== undefined ? String(next.minPrice) : null;
    queryParams['maxPrice'] = next.maxPrice !== undefined ? String(next.maxPrice) : null;
    queryParams['rating'] = next.minRating !== undefined ? String(next.minRating) : null;
    queryParams['minDiscount'] = next.minDiscount !== undefined ? String(next.minDiscount) : null;
    queryParams['availability'] = next.availability ?? null;
    queryParams['includeOutOfStock'] = next.includeOutOfStock ? 'true' : null;
    queryParams['sort'] = next.sort !== 'relevance' ? next.sort : null;
    queryParams['page'] = next.page > 1 ? String(next.page) : null;
    queryParams['limit'] = next.limit !== DEFAULT_LIMIT ? String(next.limit) : null;

    for (const oldKey of Object.keys(current.attributes)) {
      if (!(oldKey in next.attributes)) {
        queryParams[`attr_${oldKey}`] = null;
      }
    }
    for (const [attrKey, attrVal] of Object.entries(next.attributes)) {
      queryParams[`attr_${attrKey}`] = attrVal || null;
    }

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  private parseQueryParams(queryParams: ParamMap): SearchFilterState {
    const q = (queryParams.get('q') ?? '').trim();
    const rawSort = queryParams.get('sort');
    const sort: SearchSortOption =
      rawSort && VALID_SORT_OPTIONS.has(rawSort as SearchSortOption)
        ? (rawSort as SearchSortOption)
        : 'relevance';

    const page = this.parsePositiveInt(queryParams.get('page'), 1);
    const limit = this.parsePositiveInt(queryParams.get('limit'), DEFAULT_LIMIT, 48);
    const categories = this.parseCsv(queryParams.get('category'));
    const brands = this.parseCsv(queryParams.get('brand'));
    const minPrice = this.parseOptionalNumber(queryParams.get('minPrice'));
    const maxPrice = this.parseOptionalNumber(queryParams.get('maxPrice'));
    const minRating = this.parseOptionalNumber(queryParams.get('rating'));
    const minDiscount = this.parseOptionalNumber(queryParams.get('minDiscount'));
    const rawAvailability = queryParams.get('availability');
    const availability =
      rawAvailability && VALID_AVAILABILITY.has(rawAvailability as ProductAvailabilityFilter)
        ? (rawAvailability as ProductAvailabilityFilter)
        : undefined;
    const includeOutOfStock = queryParams.get('includeOutOfStock') === 'true';

    const attributes: Record<string, string> = {};
    for (const key of queryParams.keys) {
      if (key.startsWith('attr_') && key.length > 5) {
        const val = queryParams.get(key)?.trim();
        if (val) {
          attributes[key.slice(5)] = val;
        }
      }
    }

    return {
      q,
      page,
      limit,
      sort,
      categories,
      brands,
      minPrice,
      maxPrice,
      minRating,
      minDiscount,
      availability,
      includeOutOfStock,
      attributes,
    };
  }

  private parseCsv(raw: string | null): readonly string[] {
    if (!raw) {
      return [];
    }
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }

  private parsePositiveInt(raw: string | null, fallback: number, max = 1000): number {
    if (!raw) {
      return fallback;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return fallback;
    }
    return Math.min(parsed, max);
  }

  private parseOptionalNumber(raw: string | null): number | undefined {
    if (!raw) {
      return undefined;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }

  private updateSeo(state: SearchFilterState): void {
    const title = state.q
      ? `Search results for "${state.q}" | Aurelia Commerce`
      : 'Browse & Filter Products | Aurelia Commerce';
    const description = state.q
      ? `Explore curated products matching "${state.q}" with live price, brand, rating, and specification filters at Aurelia Commerce.`
      : 'Search and filter electronics, home appliances, fashion, and lifestyle essentials at Aurelia Commerce.';

    this.seoService.updateMetadata({
      title,
      description,
      canonicalPath: '/search',
      robots: 'noindex, follow',
    });
  }
}
