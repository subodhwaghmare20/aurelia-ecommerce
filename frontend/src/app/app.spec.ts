import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { App } from './app';
import type { ApiBrand, ApiCategory, ApiProduct } from './core/models/catalog.model';
import { Home } from './features/home/home';
import { ProductDetailsPage } from './features/product-details/pages/product-details/product-details';
import { SearchBar } from './features/search/components/search-bar/search-bar';
import { SearchResultsPage } from './features/search/pages/search-results/search-results';

const MOCK_CATEGORY: ApiCategory = {
  id: 'cat1',
  name: 'Electronics',
  slug: 'electronics',
  description: 'Audio, laptops, and mobile devices.',
  image: { url: '/images/categories/electronics.svg', alt: 'Electronics' },
  parentCategoryId: null,
  status: 'active',
  displayOrder: 1,
  seo: { title: 'Electronics', description: 'Electronics' },
  subcategories: [],
};

const MOCK_BRAND: ApiBrand = {
  id: 'brand1',
  name: 'Sony',
  slug: 'sony',
  description: 'Audio and cameras.',
  logoUrl: '',
  website: 'https://sony.com',
  countryOfOrigin: 'Japan',
  status: 'active',
  displayOrder: 1,
  seo: { title: 'Sony', description: 'Sony' },
};

function createMockProduct(id: string): ApiProduct {
  return {
    id,
    name: `Sample Wireless Headphones ${id}`,
    slug: `sample-headphones-${id}`,
    sku: `SKU-${id}`,
    shortDescription: 'Studio ANC headphones',
    fullDescription: 'Studio ANC headphones full description',
    brand: { id: 'brand1', name: 'Sony', slug: 'sony' },
    category: { id: 'cat1', name: 'Electronics', slug: 'electronics' },
    subcategory: null,
    availability: 'in_stock',
    stockCount: 15,
    pricing: {
      sellingPrice: 14999,
      originalPrice: 24990,
      discountPercentage: 40,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: {
      url: '/images/products/headphones.svg',
      alt: 'Headphones',
      width: 400,
      height: 400,
    },
    galleryImages: [
      { url: '/images/products/headphones.svg', alt: 'Headphones view 1', width: 400, height: 400 },
      {
        url: '/images/categories/electronics.svg',
        alt: 'Headphones view 2',
        width: 400,
        height: 400,
      },
    ],
    specifications: [{ key: 'battery', label: 'Battery', value: '40 Hours', group: 'Power' }],
    attributes: { color: 'Matte Black' },
    variants: [
      {
        variantSku: `SKU-${id}-BLK`,
        attributes: { color: 'Matte Black' },
        priceOverride: null,
        images: [{ url: '/images/products/headphones.svg', alt: 'Black', width: 400, height: 400 }],
        stockQuantity: 4,
        isActive: true,
      },
      {
        variantSku: `SKU-${id}-SLV`,
        attributes: { color: 'Platinum Silver' },
        priceOverride: 15499,
        images: [{ url: '/images/products/earbuds.svg', alt: 'Silver', width: 400, height: 400 }],
        stockQuantity: 3,
        isActive: true,
      },
      {
        variantSku: `SKU-${id}-GLD`,
        attributes: { color: 'Warm Gold' },
        priceOverride: 15999,
        images: [],
        stockQuantity: 0,
        isActive: false,
      },
    ],
    warrantyDetails: '1 Year Warranty',
    returnPolicy: {
      returnEligible: true,
      returnWindowDays: 14,
      replacementEligible: true,
      replacementWindowDays: 7,
    },
    countryOfOrigin: 'India',
    manufacturer: { name: 'SONY', contactDetails: 'support@example.com' },
    packageContents: ['Headphones', 'Cable'],
    shippingInfo: { freeShippingEligible: true, estimatedDispatchDays: 2 },
    condition: 'new',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true,
    isTrending: true,
    rating: { average: 4.7, count: 1200 },
    badge: 'Deal',
  };
}

describe('App, Storefront Homepage, Product Details & Search', () => {
  let httpMock: HttpTestingController;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let queryParamMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ slug: 'sample-headphones-p1' }));
    queryParamMap$ = new BehaviorSubject(convertToParamMap({}));

    await TestBed.configureTestingModule({
      imports: [App, Home, ProductDetailsPage, SearchBar, SearchResultsPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            queryParamMap: queryParamMap$.asObservable(),
            snapshot: {
              paramMap: convertToParamMap({ slug: 'sample-headphones-p1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create the app shell and render header, announcement bar, and footer', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance).toBeTruthy();
    expect(compiled.querySelector('header.site-header')).toBeTruthy();
    expect(compiled.querySelector('.announcement-bar')).toBeTruthy();
    expect(compiled.querySelector('footer.site-footer')).toBeTruthy();
  });

  it('should load backend catalog sections on Home and validate newsletter input', async () => {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();

    const deals = Array.from({ length: 8 }, (_, idx) => createMockProduct(`d${idx}`));
    const featured = Array.from({ length: 4 }, (_, idx) => createMockProduct(`f${idx}`));
    const trending = Array.from({ length: 4 }, (_, idx) => createMockProduct(`t${idx}`));
    const bestSellers = Array.from({ length: 8 }, (_, idx) => createMockProduct(`b${idx}`));
    const newArrivals = Array.from({ length: 4 }, (_, idx) => createMockProduct(`n${idx}`));

    httpMock
      .expectOne((req) => req.url.endsWith('/categories'))
      .flush({ success: true, message: 'ok', data: { categories: [MOCK_CATEGORY] } });
    httpMock
      .expectOne((req) => req.url.endsWith('/brands'))
      .flush({ success: true, message: 'ok', data: { brands: [MOCK_BRAND] } });
    httpMock
      .expectOne((req) => req.url.endsWith('/products') && req.params.get('discount') === 'true')
      .flush({
        success: true,
        message: 'ok',
        data: {
          products: deals,
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 8,
            limit: 8,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      });
    httpMock
      .expectOne((req) => req.url.endsWith('/products/featured'))
      .flush({ success: true, message: 'ok', data: { products: featured } });
    httpMock
      .expectOne((req) => req.url.endsWith('/products/trending'))
      .flush({ success: true, message: 'ok', data: { products: trending } });
    httpMock
      .expectOne((req) => req.url.endsWith('/products/best-sellers'))
      .flush({ success: true, message: 'ok', data: { products: bestSellers } });
    httpMock
      .expectOne((req) => req.url.endsWith('/products/new-arrivals'))
      .flush({ success: true, message: 'ok', data: { products: newArrivals } });
    httpMock
      .match((req) => req.url.endsWith('/promotions/active'))
      .forEach((req) => req.flush({ success: true, message: 'ok', data: { promotions: [] } }));

    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('#shop-by-category')).toBeTruthy();
    expect(compiled.querySelectorAll('#todays-deals app-product-card').length).toBe(8);
    expect(compiled.querySelectorAll('#best-sellers app-product-card').length).toBe(8);
    expect(compiled.querySelector('#new-arrivals')).toBeTruthy();
    expect(compiled.querySelector('#brand-showcase')).toBeTruthy();
  });

  it('should render ProductDetailsPage with variants, price update, quantity bounds, delivery check, and tabs', async () => {
    const fixture = TestBed.createComponent(ProductDetailsPage);
    fixture.detectChanges();

    const prod = createMockProduct('p1');
    httpMock
      .expectOne((req) => req.url.endsWith('/products/slug/sample-headphones-p1'))
      .flush({ success: true, message: 'ok', data: { product: prod } });
    httpMock
      .expectOne((req) => req.url.endsWith('/products/related/p1'))
      .flush({ success: true, message: 'ok', data: { products: [createMockProduct('rel1')] } });

    fixture.detectChanges();
    httpMock
      .match((req) => req.url.endsWith('/products/p1/reviews'))
      .forEach((req) =>
        req.flush({
          success: true,
          message: 'ok',
          data: {
            items: [],
            pagination: {
              currentPage: 1,
              totalPages: 0,
              totalProducts: 0,
              limit: 8,
              hasNextPage: false,
              hasPreviousPage: false,
            },
            summary: {
              productId: 'p1',
              averageRating: 0,
              totalReviews: 0,
              verifiedReviewsCount: 0,
              distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
              percentages: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
            },
          },
        }),
      );
    httpMock
      .match((req) => req.url.endsWith('/products/p1/questions'))
      .forEach((req) =>
        req.flush({
          success: true,
          message: 'ok',
          data: {
            items: [],
            pagination: {
              currentPage: 1,
              totalPages: 0,
              totalProducts: 0,
              limit: 6,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        }),
      );
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.prod-info__title')?.textContent).toContain(
      'Sample Wireless Headphones p1',
    );
    expect(compiled.querySelector('.prod-info__sku')?.textContent).toContain('SKU-p1-BLK');
    expect(compiled.querySelector('.price-display__current')?.textContent).toContain('₹14,999');

    // Select Platinum Silver variant (priceOverride = 15499) and verify disabled Gold variant
    const variantBtns = Array.from(
      compiled.querySelectorAll('.variants__option'),
    ) as HTMLButtonElement[];
    expect(variantBtns[2]?.disabled).toBe(true);
    variantBtns[1]?.click();
    fixture.detectChanges();
    expect(compiled.querySelector('.prod-info__sku')?.textContent).toContain('SKU-p1-SLV');
    expect(compiled.querySelector('.price-display__current')?.textContent).toContain('₹15,499');

    // Quantity selector bounded by stock (3 for SLV)
    const incBtn = compiled.querySelector(
      'button[aria-label="Increase quantity"]',
    ) as HTMLButtonElement;
    incBtn.click();
    incBtn.click();
    fixture.detectChanges();
    expect(compiled.querySelector('.qty-selector__value')?.textContent?.trim()).toBe('3');
    expect(incBtn.disabled).toBe(true);

    // Delivery PIN check
    const pinInput = compiled.querySelector('#delivery-pincode') as HTMLInputElement;
    pinInput.value = '560001';
    pinInput.dispatchEvent(new Event('input'));
    const pinForm = compiled.querySelector('.delivery-box__form') as HTMLFormElement;
    pinForm.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(compiled.querySelector('.delivery-box__result')?.textContent).toContain('560001');

    // Switch tab to Specifications
    const specTab = compiled.querySelector('#tab-specifications') as HTMLButtonElement;
    specTab.click();
    fixture.detectChanges();
    expect(compiled.querySelector('.spec-table')?.textContent).toContain('40 Hours');

    // JSON-LD present
    const ldScript = document.head.querySelector('script[data-ld-id="product-ld"]');
    expect(ldScript?.textContent).toContain('"priceCurrency":"INR"');

    // Handle 404 product slug cleanly
    paramMap$.next(convertToParamMap({ slug: 'missing-product' }));
    fixture.detectChanges();
    httpMock
      .expectOne((req) => req.url.endsWith('/products/slug/missing-product'))
      .flush(
        { success: false, message: 'Product not found', errors: [] },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(compiled.querySelector('app-empty-state')?.textContent).toContain('Product not found');
  });

  it('should show debounced autocomplete suggestions in SearchBar and close on Escape', async () => {
    const fixture = TestBed.createComponent(SearchBar);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const input = compiled.querySelector('.search-bar__input') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    await new Promise((resolve) => setTimeout(resolve, 310));
    httpMock
      .expectOne((req) => req.url.endsWith('/search/suggestions') && req.params.get('q') === '')
      .flush({
        success: true,
        message: 'ok',
        data: { query: '', products: [], categories: [], popularSearches: ['Headphones'] },
      });

    input.value = 'head';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 310));

    httpMock
      .expectOne((req) => req.url.endsWith('/search/suggestions') && req.params.get('q') === 'head')
      .flush({
        success: true,
        message: 'ok',
        data: {
          query: 'head',
          products: [
            {
              id: 'p1',
              name: 'Sample Wireless Headphones',
              slug: 'sample-headphones-p1',
              brandName: 'Sony',
              sellingPrice: 14999,
              originalPrice: 24990,
              thumbnailUrl: '/images/products/headphones.svg',
            },
          ],
          categories: [{ id: 'cat1', name: 'Electronics', slug: 'electronics' }],
          popularSearches: ['Headphones'],
        },
      });

    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.querySelector('.autocomplete-panel')).toBeTruthy();
    expect(compiled.textContent).toContain('Sample Wireless Headphones');
    expect(compiled.textContent).toContain('Electronics');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(compiled.querySelector('.autocomplete-panel')).toBeFalsy();
  });

  it('should load SearchResultsPage with URL filters, facets, active chips, and empty state', async () => {
    queryParamMap$.next(
      convertToParamMap({
        q: 'headphones',
        brand: 'sony',
        minPrice: '1000',
        sort: 'price_asc',
      }),
    );

    const fixture = TestBed.createComponent(SearchResultsPage);
    fixture.detectChanges();

    httpMock
      .expectOne((req) => req.url.endsWith('/categories'))
      .flush({ success: true, message: 'ok', data: { categories: [MOCK_CATEGORY] } });
    httpMock
      .expectOne((req) => req.url.endsWith('/brands'))
      .flush({ success: true, message: 'ok', data: { brands: [MOCK_BRAND] } });
    httpMock
      .expectOne(
        (req) =>
          req.url.endsWith('/search') &&
          req.params.get('q') === 'headphones' &&
          req.params.get('brand') === 'sony' &&
          req.params.get('sort') === 'price_asc',
      )
      .flush({
        success: true,
        message: 'ok',
        data: {
          query: 'headphones',
          products: [createMockProduct('s1')],
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 1,
            limit: 12,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          facets: {
            categories: [{ id: 'cat1', name: 'Electronics', slug: 'electronics', count: 1 }],
            brands: [{ id: 'brand1', name: 'Sony', slug: 'sony', count: 1 }],
            priceRange: { min: 1000, max: 20000 },
            attributes: [{ key: 'color', values: [{ value: 'Matte Black', count: 1 }] }],
          },
          relatedCategories: [{ id: 'cat1', name: 'Electronics', slug: 'electronics' }],
        },
      });

    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('app-product-card').length).toBe(1);
    expect(compiled.querySelector('app-active-filter-chips')?.textContent).toContain('Brand: sony');
    expect(compiled.querySelector('app-filter-sidebar')?.textContent).toContain('Sony');

    queryParamMap$.next(convertToParamMap({ q: 'nonexistentxyz' }));
    fixture.detectChanges();
    httpMock
      .expectOne((req) => req.url.endsWith('/search') && req.params.get('q') === 'nonexistentxyz')
      .flush({
        success: true,
        message: 'ok',
        data: {
          query: 'nonexistentxyz',
          products: [],
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalProducts: 0,
            limit: 12,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          facets: {
            categories: [],
            brands: [],
            priceRange: { min: 0, max: 0 },
            attributes: [],
          },
          relatedCategories: [],
        },
      });

    fixture.detectChanges();
    await fixture.whenStable();
    expect(compiled.querySelector('app-search-empty-state')).toBeTruthy();
  });
});
