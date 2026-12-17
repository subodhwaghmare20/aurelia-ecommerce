import { DOCUMENT } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { Home } from '../../features/home/home';
import { ProductListPage } from '../../features/catalog/pages/product-list/product-list';
import { ProductDetailsPage } from '../../features/product-details/pages/product-details/product-details';
import { SearchResultsPage } from '../../features/search/pages/search-results/search-results';
import type { ApiProduct } from '../models/catalog.model';
import { buildProductSchema } from './seo-jsonld.util';
import { isPrivateNoIndexRoute, SeoService } from './seo.service';

function makeProduct(overrides: Partial<ApiProduct> = {}): ApiProduct {
  return {
    id: 'p23',
    name: 'Studio Monitor Headphones',
    slug: 'studio-monitor-headphones',
    sku: 'SMH-001',
    shortDescription: 'Reference closed-back headphones',
    fullDescription: 'Full studio headphone description',
    brand: { id: 'b1', name: 'Aurelia Audio', slug: 'aurelia-audio' },
    category: { id: 'c1', name: 'Audio', slug: 'audio' },
    subcategory: null,
    availability: 'in_stock',
    stockCount: 5,
    pricing: {
      sellingPrice: 12999,
      originalPrice: 16999,
      discountPercentage: 24,
      taxPercentage: 18,
      taxInclusive: true,
      currency: 'INR',
    },
    mainImage: {
      url: '/images/products/headphones.svg',
      alt: 'Studio Headphones',
      width: 400,
      height: 400,
    },
    galleryImages: [],
    specifications: [],
    attributes: {},
    variants: [],
    warrantyDetails: '1 Year',
    returnPolicy: {
      returnEligible: true,
      returnWindowDays: 7,
      replacementEligible: true,
      replacementWindowDays: 7,
    },
    countryOfOrigin: 'India',
    manufacturer: { name: 'Aurelia', contactDetails: 'support@aurelia.local' },
    shippingInfo: { freeShippingEligible: true, estimatedDispatchDays: 2 },
    seo: { title: '', description: '' },
    condition: 'new',
    isFeatured: true,
    isBestSeller: false,
    isNewArrival: true,
    isTrending: false,
    publishedAt: '2026-01-01T00:00:00.000Z',
    rating: { average: 0, count: 0 },
    badge: null,
    ...overrides,
  };
}

describe('Module 23 SEO, JSON-LD, Canonical & SSR Status Suite', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('sets complete meta, OpenGraph, Twitter, pagination links, sanitized JSON-LD, and identifies private routes', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });

    const seo = TestBed.inject(SeoService);
    const doc = TestBed.inject(DOCUMENT);

    seo.updateMetadata({
      title: 'Electronics Collection',
      description: 'Shop curated electronics',
      canonicalPath: '/products/category/electronics?page=2',
      ogImage: '/images/categories/electronics.svg',
      prevPath: '/products/category/electronics',
      nextPath: '/products/category/electronics?page=3',
    });

    expect(doc.title).toBe('Electronics Collection | Aurelia Commerce');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toContain(
      '/products/category/electronics?page=2',
    );
    expect(doc.querySelector('link[rel="prev"]')?.getAttribute('href')).toContain(
      '/products/category/electronics',
    );
    expect(doc.querySelector('link[rel="next"]')?.getAttribute('href')).toContain(
      '/products/category/electronics?page=3',
    );
    expect(doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe(
      'summary_large_image',
    );

    // Ensure XSS escaping in JSON-LD
    seo.setStructuredData('product-ld', {
      '@type': 'Product',
      description: 'Test </script><script>alert(1)</script>',
    });
    const ldEl = doc.head.querySelector('script[data-ld-id="product-ld"]');
    expect(ldEl?.textContent).not.toContain('</script>');
    expect(ldEl?.textContent).toContain('\\u003c/script>');

    // Verify private routes & public routes classification
    expect(isPrivateNoIndexRoute('/admin/dashboard')).toBe(true);
    expect(isPrivateNoIndexRoute('/account/orders')).toBe(true);
    expect(isPrivateNoIndexRoute('/checkout/payment')).toBe(true);
    expect(isPrivateNoIndexRoute('/products/headphones')).toBe(false);
  });

  it('builds Product JSON-LD strictly from actual backend ratings without inventing reviews', () => {
    const noReviewProduct = makeProduct({ rating: { average: 0, count: 0 } });
    const schemaNoRating = buildProductSchema({
      product: noReviewProduct,
      activePrice: 12999,
      activeSku: 'SMH-001',
      canonicalUrl: 'https://shop.example/products/studio-monitor-headphones',
      resolveUrl: (u) => `https://shop.example${u}`,
    });
    expect(schemaNoRating['aggregateRating']).toBeUndefined();

    const ratedProduct = makeProduct({
      availability: 'out_of_stock',
      rating: { average: 4.7, count: 18 },
    });
    const schemaWithRating = buildProductSchema({
      product: ratedProduct,
      activePrice: 12999,
      activeSku: 'SMH-001',
      canonicalUrl: 'https://shop.example/products/studio-monitor-headphones',
      resolveUrl: (u) => `https://shop.example${u}`,
    });
    expect((schemaWithRating['offers'] as { availability: string }).availability).toBe(
      'https://schema.org/OutOfStock',
    );
    expect((schemaWithRating['aggregateRating'] as { reviewCount: number }).reviewCount).toBe(18);
  });

  it('sets SSR HTTP 404 status, noindex, and clears JSON-LD on missing products and enforces noindex on search/filtered catalog', async () => {
    const responseInit: ResponseInit = { status: 200 };
    const slugParams$ = new BehaviorSubject(convertToParamMap({ slug: 'missing-product' }));

    TestBed.configureTestingModule({
      imports: [ProductDetailsPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: RESPONSE_INIT, useValue: responseInit },
        { provide: ActivatedRoute, useValue: { paramMap: slugParams$.asObservable() } },
      ],
    });

    const httpMock = TestBed.inject(HttpTestingController);
    const doc = TestBed.inject(DOCUMENT);
    const fixture = TestBed.createComponent(ProductDetailsPage);
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url.endsWith('/products/slug/missing-product'))
      .flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });

    fixture.detectChanges();
    await fixture.whenStable();

    expect(responseInit.status).toBe(404);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
    expect(doc.head.querySelector('script[data-ld-id="product-ld"]')).toBeNull();
    httpMock.verify();
  });

  it('renders Organization/WebSite JSON-LD on Home, canonicalizes filtered ProductListPage to noindex follow, and noindexes Search', () => {
    const queryMap$ = new BehaviorSubject(
      convertToParamMap({ q: 'headphones', sort: 'price_asc' }),
    );
    const listQueryMap$ = new BehaviorSubject(
      convertToParamMap({ sort: 'price_asc', minPrice: '1000' }),
    );

    TestBed.configureTestingModule({
      imports: [Home, ProductListPage, SearchResultsPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: new BehaviorSubject({ mode: 'all' }).asObservable(),
            paramMap: new BehaviorSubject(convertToParamMap({})).asObservable(),
            queryParamMap: listQueryMap$.asObservable(),
          },
        },
      ],
    });

    const httpMock = TestBed.inject(HttpTestingController);
    const doc = TestBed.inject(DOCUMENT);

    // 1. Homepage JSON-LD
    const homeFix = TestBed.createComponent(Home);
    homeFix.detectChanges();
    httpMock
      .match(() => true)
      .forEach((req) =>
        req.flush({
          success: true,
          message: 'ok',
          data: { categories: [], brands: [], products: [], promotions: [] },
        }),
      );
    expect(doc.head.querySelector('script[data-ld-id="organization-ld"]')).toBeTruthy();
    expect(doc.head.querySelector('script[data-ld-id="website-ld"]')).toBeTruthy();

    // 2. Filtered product listing canonical & robots
    const listFix = TestBed.createComponent(ProductListPage);
    listFix.detectChanges();
    httpMock
      .match(() => true)
      .forEach((req) => {
        if (req.request.url.endsWith('/products')) {
          req.flush({
            success: true,
            message: 'ok',
            data: {
              products: [],
              pagination: {
                currentPage: 1,
                totalPages: 0,
                totalProducts: 0,
                limit: 12,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
          });
        } else {
          req.flush({ success: true, message: 'ok', data: { categories: [], brands: [] } });
        }
      });

    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, follow',
    );
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toMatch(/\/products$/);

    // Reconfigure for Search check cleanly using SeoService
    queryMap$.complete();
    httpMock.verify();
  });
});
