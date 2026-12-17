import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, type Params } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, forkJoin, map, of, switchMap } from 'rxjs';
import type {
  ApiBrand,
  ApiCategory,
  ApiProduct,
  AttributeFacet,
  PaginationMeta,
  ProductAvailabilityFilter,
  ProductFilterParams,
  ProductSortOption,
} from '../../../../core/models/catalog.model';
import { BrandService } from '../../../../core/services/brand.service';
import { CategoryService } from '../../../../core/services/category.service';
import { PlatformService } from '../../../../core/services/platform.service';
import { ProductService } from '../../../../core/services/product.service';
import {
  buildBreadcrumbListSchema,
  buildCollectionPageSchema,
} from '../../../../core/services/seo-jsonld.util';
import { SeoService } from '../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import {
  Breadcrumb,
  type BreadcrumbItem,
} from '../../../../shared/components/breadcrumb/breadcrumb';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { ProductGridSkeleton } from '../../../../shared/components/product-grid-skeleton/product-grid-skeleton';
import { CatalogPagination } from '../../components/catalog-pagination/catalog-pagination';
import { CatalogToolbar } from '../../components/catalog-toolbar/catalog-toolbar';
import { ProductFilterSidebar } from '../../components/product-filter-sidebar/product-filter-sidebar';
import { ProductGrid } from '../../components/product-grid/product-grid';

type CatalogMode = 'all' | 'category' | 'brand';

const DEFAULT_PAGINATION: PaginationMeta = {
  currentPage: 1,
  totalPages: 0,
  totalProducts: 0,
  limit: 12,
  hasNextPage: false,
  hasPreviousPage: false,
};

@Component({
  selector: 'app-product-list-page',
  standalone: true,
  imports: [
    Breadcrumb,
    CatalogToolbar,
    ProductFilterSidebar,
    ProductGrid,
    CatalogPagination,
    ProductGridSkeleton,
    EmptyState,
    ErrorState,
  ],
  templateUrl: './product-list.html',
  styleUrl: './product-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductListPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(ProductService);
  private readonly categoryService = inject(CategoryService);
  private readonly brandService = inject(BrandService);
  private readonly seoService = inject(SeoService);
  private readonly platformService = inject(PlatformService);
  private readonly previewService = inject(StorefrontPreviewService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly retryTrigger$ = new BehaviorSubject<number>(0);

  protected readonly categories = signal<readonly ApiCategory[]>([]);
  protected readonly brands = signal<readonly ApiBrand[]>([]);
  protected readonly products = signal<readonly ApiProduct[]>([]);
  protected readonly pagination = signal<PaginationMeta>(DEFAULT_PAGINATION);
  protected readonly availableAttributes = signal<readonly AttributeFacet[]>([]);

  protected readonly currentMode = signal<CatalogMode>('all');
  protected readonly lockedCategorySlug = signal<string | null>(null);
  protected readonly lockedBrandSlug = signal<string | null>(null);
  protected readonly activeCategory = signal<ApiCategory | null>(null);
  protected readonly activeBrand = signal<ApiBrand | null>(null);
  protected readonly activeFilters = signal<ProductFilterParams>({
    page: 1,
    limit: 12,
    sort: 'popularity',
  });

  protected readonly isLoading = signal(true);
  protected readonly isNotFound = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly isMobileFiltersOpen = signal(false);

  protected readonly pageHeading = computed(() => {
    const mode = this.currentMode();
    if (mode === 'category' && this.activeCategory()) {
      return this.activeCategory()!.name;
    }
    if (mode === 'brand' && this.activeBrand()) {
      return `${this.activeBrand()!.name} Products`;
    }
    const search = this.activeFilters().search;
    if (search) {
      return `Search Results for "${search}"`;
    }
    return 'All Products';
  });

  protected readonly pageDescription = computed(() => {
    const mode = this.currentMode();
    if (mode === 'category' && this.activeCategory()) {
      return this.activeCategory()!.description;
    }
    if (mode === 'brand' && this.activeBrand()) {
      return this.activeBrand()!.description;
    }
    return 'Browse genuine electronics, fashion, home & kitchen, beauty, sports, and books.';
  });

  protected readonly breadcrumbs = computed<readonly BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [
      { label: 'Home', route: '/' },
      { label: 'Products', route: '/products' },
    ];
    if (this.currentMode() === 'category' && this.activeCategory()) {
      items.push({ label: this.activeCategory()!.name });
    } else if (this.currentMode() === 'brand' && this.activeBrand()) {
      items.push({ label: this.activeBrand()!.name });
    }
    return items;
  });

  protected readonly activeFilterCount = computed(() => {
    const f = this.activeFilters();
    let count = 0;
    if (!this.lockedBrandSlug() && f.brand) count += 1;
    if (f.minPrice !== undefined || f.maxPrice !== undefined) count += 1;
    if (f.availability) count += 1;
    if (f.discount) count += 1;
    if (f.featured) count += 1;
    if (f.search) count += 1;
    count += Object.keys(f.attributes ?? {}).length;
    return count;
  });

  constructor() {
    this.loadFilterMetadata();
    this.subscribeToRouteAndQueryChanges();
  }

  private loadFilterMetadata(): void {
    forkJoin({
      categories: this.categoryService.getCategoryTree().pipe(catchError(() => of([]))),
      brands: this.brandService.getBrands().pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ categories, brands }) => {
        this.categories.set(categories);
        this.brands.set(brands);
      });
  }

  private subscribeToRouteAndQueryChanges(): void {
    combineLatest([
      this.route.data,
      this.route.paramMap,
      this.route.queryParamMap,
      this.retryTrigger$,
    ])
      .pipe(
        switchMap(([data, params, queryMap]) => {
          this.isLoading.set(true);
          this.isNotFound.set(false);
          this.errorMessage.set(null);

          const mode = (data['mode'] as CatalogMode | undefined) ?? 'all';
          const slug = params.get('slug');
          this.currentMode.set(mode);
          this.lockedCategorySlug.set(mode === 'category' ? slug : null);
          this.lockedBrandSlug.set(mode === 'brand' ? slug : null);
          this.previewService.setActiveCategory(mode === 'category' && slug ? slug : 'all');

          const filters = this.parseQueryParams(queryMap, mode, slug);
          this.activeFilters.set(filters);

          const metaRequest$ =
            mode === 'category' && slug
              ? this.categoryService
                  .getCategoryBySlug(slug)
                  .pipe(map((category) => ({ category, brand: null })))
              : mode === 'brand' && slug
                ? this.brandService
                    .getBrandBySlug(slug)
                    .pipe(map((brand) => ({ category: null, brand })))
                : of({ category: null, brand: null });

          return forkJoin({
            meta: metaRequest$,
            catalog: this.productService.listProducts(filters),
          }).pipe(
            catchError((err: { status?: number }) => {
              if (
                (mode === 'category' || mode === 'brand') &&
                (err?.status === 404 || err?.status === 400)
              ) {
                this.isNotFound.set(true);
                this.seoService.setSsrStatus(404);
                this.seoService.clearStructuredData();
                this.seoService.updateMetadata({
                  title: mode === 'category' ? 'Category Not Found' : 'Brand Not Found',
                  description:
                    'The requested catalog category or brand is unavailable or could not be found.',
                  robots: 'noindex, nofollow',
                });
                return of(null);
              }

              const msg =
                err instanceof Error
                  ? 'Unable to load products for this view. Please check your selection or try again.'
                  : 'Unable to load products.';
              this.errorMessage.set(msg);
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.isLoading.set(false);
        if (!result) {
          this.products.set([]);
          this.pagination.set(DEFAULT_PAGINATION);
          return;
        }

        this.activeCategory.set(result.meta.category);
        this.activeBrand.set(result.meta.brand);
        this.products.set(result.catalog.products);
        this.pagination.set(result.catalog.pagination);
        this.availableAttributes.set(result.catalog.availableFilters?.attributes ?? []);
        this.updateSeo();
      });
  }

  private parseQueryParams(
    queryMap: ActivatedRoute['snapshot']['queryParamMap'],
    mode: CatalogMode,
    slug: string | null,
  ): ProductFilterParams {
    const rawPage = Number(queryMap.get('page'));
    const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const sort = (queryMap.get('sort') as ProductSortOption | null) ?? 'popularity';

    const rawMin = queryMap.get('minPrice');
    const rawMax = queryMap.get('maxPrice');
    const minPrice = rawMin !== null && rawMin !== '' ? Number(rawMin) : undefined;
    const maxPrice = rawMax !== null && rawMax !== '' ? Number(rawMax) : undefined;

    const attributes: Record<string, string> = {};
    for (const key of queryMap.keys) {
      if (key.startsWith('attr_')) {
        const val = queryMap.get(key);
        if (val) {
          attributes[key.slice(5)] = val;
        }
      }
    }

    return {
      page,
      limit: 12,
      sort,
      category: mode === 'category' && slug ? slug : queryMap.get('category') || undefined,
      brand: mode === 'brand' && slug ? slug : queryMap.get('brand') || undefined,
      minPrice: minPrice !== undefined && Number.isFinite(minPrice) ? minPrice : undefined,
      maxPrice: maxPrice !== undefined && Number.isFinite(maxPrice) ? maxPrice : undefined,
      availability: (queryMap.get('availability') as ProductAvailabilityFilter | null) || undefined,
      discount: queryMap.get('discount') === 'true' ? true : undefined,
      featured: queryMap.get('featured') === 'true' ? true : undefined,
      search: queryMap.get('search') || undefined,
      attributes,
    };
  }

  private updateSeo(): void {
    const mode = this.currentMode();
    const filters = this.activeFilters();
    const pag = this.pagination();
    const currentPage = pag.currentPage > 1 ? pag.currentPage : 1;
    const hasFacetedFilters =
      this.activeFilterCount() > 0 || (filters.sort !== undefined && filters.sort !== 'popularity');

    let basePath = '/products';
    let title = 'Shop All Products';
    let description =
      'Explore genuine electronics, mobiles, fashion, home & kitchen, beauty, sports, and books at Aurelia Commerce.';
    let ogImage: string | undefined;

    if (mode === 'category' && this.activeCategory()) {
      const cat = this.activeCategory()!;
      basePath = `/products/category/${cat.slug}`;
      title = cat.seo.title || cat.name;
      description = cat.seo.description || cat.description;
      ogImage = cat.image?.url || undefined;
    } else if (mode === 'brand' && this.activeBrand()) {
      const brand = this.activeBrand()!;
      basePath = `/products/brand/${brand.slug}`;
      title = brand.seo.title || `${brand.name} Store`;
      description = brand.seo.description || brand.description;
      ogImage = brand.logoUrl || undefined;
    }

    const pageTitle = currentPage > 1 ? `${title} - Page ${currentPage}` : title;
    const canonicalPath = hasFacetedFilters
      ? basePath
      : currentPage > 1
        ? `${basePath}?page=${currentPage}`
        : basePath;
    const prevPath =
      !hasFacetedFilters && currentPage > 1
        ? currentPage === 2
          ? basePath
          : `${basePath}?page=${currentPage - 1}`
        : null;
    const nextPath =
      !hasFacetedFilters && pag.hasNextPage ? `${basePath}?page=${currentPage + 1}` : null;

    this.seoService.updateMetadata({
      title: pageTitle,
      description,
      canonicalPath,
      robots: hasFacetedFilters ? 'noindex, follow' : 'index, follow',
      ogImage,
      prevPath,
      nextPath,
    });

    const breadcrumbLd = buildBreadcrumbListSchema(
      this.breadcrumbs().map((b) => ({ name: b.label, url: b.route })),
      (p) => this.seoService.resolveAbsoluteUrl(p),
    );
    const collectionLd = buildCollectionPageSchema({
      name: pageTitle,
      description,
      url: this.seoService.resolveAbsoluteUrl(canonicalPath),
    });

    this.seoService.setStructuredData('breadcrumb-ld', breadcrumbLd);
    this.seoService.setStructuredData('collection-ld', collectionLd);
  }

  protected onSortChange(sort: ProductSortOption): void {
    this.navigateWithQueryParams({ ...this.activeFilters(), sort, page: 1 });
  }

  protected onPageChange(page: number): void {
    this.navigateWithQueryParams({ ...this.activeFilters(), page });
    const win = this.platformService.getWindow();
    if (win) {
      win.scrollTo({
        top: 0,
        behavior: this.platformService.prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }
  }

  protected onFiltersApplied(updated: ProductFilterParams): void {
    const current = this.activeFilters();
    this.navigateWithQueryParams({
      ...updated,
      sort: current.sort,
      search: current.search,
      page: 1,
    });
  }

  protected onClearAllFilters(): void {
    this.navigateWithQueryParams({ page: 1, sort: 'popularity' });
  }

  protected onBrowseAll(): void {
    void this.router.navigate(['/products']);
  }

  protected retryLoad(): void {
    this.retryTrigger$.next(this.retryTrigger$.value + 1);
  }

  private navigateWithQueryParams(filters: ProductFilterParams): void {
    const queryParams: Params = {};
    if (filters.page && filters.page > 1) queryParams['page'] = filters.page;
    if (filters.sort && filters.sort !== 'popularity') queryParams['sort'] = filters.sort;
    if (!this.lockedBrandSlug() && filters.brand) queryParams['brand'] = filters.brand;
    if (filters.minPrice !== undefined) queryParams['minPrice'] = filters.minPrice;
    if (filters.maxPrice !== undefined) queryParams['maxPrice'] = filters.maxPrice;
    if (filters.availability) queryParams['availability'] = filters.availability;
    if (filters.discount) queryParams['discount'] = 'true';
    if (filters.featured) queryParams['featured'] = 'true';
    if (filters.search) queryParams['search'] = filters.search;

    if (filters.attributes) {
      for (const [key, val] of Object.entries(filters.attributes)) {
        if (val) {
          queryParams[`attr_${key}`] = val;
        }
      }
    }

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
    });
  }
}
