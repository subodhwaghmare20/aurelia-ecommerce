import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import type {
  ApiProduct,
  CatalogImage,
  ProductVariant,
} from '../../../../core/models/catalog.model';
import { PlatformService } from '../../../../core/services/platform.service';
import {
  buildBreadcrumbListSchema,
  buildProductSchema,
} from '../../../../core/services/seo-jsonld.util';
import { SeoService } from '../../../../core/services/seo.service';
import {
  Breadcrumb,
  type BreadcrumbItem,
} from '../../../../shared/components/breadcrumb/breadcrumb';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state';
import { ErrorState } from '../../../../shared/components/error-state/error-state';
import { ProductGallery } from '../../components/product-gallery/product-gallery';
import { ProductInformation } from '../../components/product-information/product-information';
import { ProductTabs } from '../../components/product-tabs/product-tabs';
import { RelatedProducts } from '../../components/related-products/related-products';
import { RecentlyViewedSection } from '../../../recently-viewed/components/recently-viewed-section/recently-viewed-section';
import { RecentlyViewedService } from '../../../recently-viewed/services/recently-viewed.service';
import { ProductQaSection } from '../../../reviews/components/product-qa-section/product-qa-section';
import { ProductReviewsSection } from '../../../reviews/components/product-reviews-section/product-reviews-section';
import { ProductDetailsService } from '../../services/product-details.service';

@Component({
  selector: 'app-product-details-page',
  standalone: true,
  imports: [
    Breadcrumb,
    EmptyState,
    ErrorState,
    ProductGallery,
    ProductInformation,
    ProductTabs,
    ProductReviewsSection,
    ProductQaSection,
    RelatedProducts,
    RecentlyViewedSection,
  ],
  templateUrl: './product-details.html',
  styleUrl: './product-details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly detailsService = inject(ProductDetailsService);
  private readonly recentlyViewedService = inject(RecentlyViewedService);
  private readonly seoService = inject(SeoService);
  private readonly platformService = inject(PlatformService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isLoading = signal(true);
  protected readonly isNotFound = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly product = signal<ApiProduct | null>(null);
  protected readonly selectedVariant = signal<ProductVariant | null>(null);
  protected readonly relatedProducts = signal<readonly ApiProduct[]>([]);
  private readonly isBrowserHydrated = signal(false);
  private lastRecordedProductId: string | null = null;

  protected readonly galleryImages = computed<readonly CatalogImage[]>(() => {
    const prod = this.product();
    if (!prod) {
      return [];
    }

    const variantImgs = this.selectedVariant()?.images ?? [];
    const baseImgs = [prod.mainImage, ...(prod.galleryImages ?? [])];
    const seen = new Set<string>();
    const combined: CatalogImage[] = [];

    for (const img of [...variantImgs, ...baseImgs]) {
      if (img?.url && !seen.has(img.url)) {
        seen.add(img.url);
        combined.push(img);
      }
    }

    return combined;
  });

  protected readonly breadcrumbs = computed<readonly BreadcrumbItem[]>(() => {
    const prod = this.product();
    if (!prod) {
      return [
        { label: 'Home', route: '/' },
        { label: 'Products', route: '/products' },
      ];
    }

    const items: BreadcrumbItem[] = [
      { label: 'Home', route: '/' },
      { label: 'Products', route: '/products' },
      { label: prod.category.name, route: `/products/category/${prod.category.slug}` },
    ];

    if (prod.subcategory) {
      items.push({
        label: prod.subcategory.name,
        route: `/products/category/${prod.subcategory.slug}`,
      });
    }

    items.push({ label: prod.name });
    return items;
  });

  constructor() {
    afterNextRender(() => {
      this.isBrowserHydrated.set(true);
    });

    effect(() => {
      const hydrated = this.isBrowserHydrated();
      const prod = this.product();
      if (!hydrated || !prod) {
        return;
      }
      if (this.lastRecordedProductId !== prod.id) {
        this.lastRecordedProductId = prod.id;
        untracked(() => this.recentlyViewedService.recordVisit(prod));
      }
    });

    this.destroyRef.onDestroy(() => {
      this.seoService.setStructuredData('product-ld', null);
      this.seoService.setStructuredData('breadcrumb-ld', null);
    });

    this.subscribeToSlugChanges();
  }

  private subscribeToSlugChanges(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('slug') ?? ''),
        switchMap((slug) => {
          this.isLoading.set(true);
          this.isNotFound.set(false);
          this.errorMessage.set(null);
          this.product.set(null);
          this.selectedVariant.set(null);
          this.relatedProducts.set([]);

          if (!slug) {
            this.isNotFound.set(true);
            return of(null);
          }

          return this.detailsService.getProductBySlug(slug).pipe(
            switchMap((prod) =>
              this.detailsService.getRelatedProducts(prod.id, 4).pipe(
                catchError(() => of([] as readonly ApiProduct[])),
                map((related) => ({ prod, related })),
              ),
            ),
            catchError((err: { status?: number }) => {
              if (err?.status === 404 || err?.status === 400) {
                this.isNotFound.set(true);
              } else {
                this.errorMessage.set('Unable to load product details. Please try again.');
              }
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.isLoading.set(false);
        if (!result) {
          if (this.isNotFound()) {
            this.seoService.setSsrStatus(404);
            this.seoService.updateMetadata({
              title: 'Product Not Found',
              description: 'The requested product is unavailable or could not be found.',
              robots: 'noindex, nofollow',
            });
            this.seoService.setStructuredData('product-ld', null);
            this.seoService.setStructuredData('breadcrumb-ld', null);
          }
          return;
        }

        const { prod, related } = result;
        this.product.set(prod);
        this.selectedVariant.set(
          this.detailsService.getInitialSelectedVariant(prod.variants ?? []),
        );
        this.relatedProducts.set(related);
        this.applyProductSeo(prod);

        const win = this.platformService.getWindow();
        if (win) {
          win.scrollTo({ top: 0, behavior: 'auto' });
        }
      });
  }

  private applyProductSeo(prod: ApiProduct): void {
    const activeVariant = this.selectedVariant();
    const activePrice = activeVariant?.priceOverride ?? prod.pricing.sellingPrice;
    const activeSku = activeVariant?.variantSku ?? prod.sku;
    const canonicalPath = prod.seo?.canonicalUrl || `/products/${prod.slug}`;
    const canonicalUrl = this.seoService.resolveAbsoluteUrl(canonicalPath);

    this.seoService.updateMetadata({
      title: prod.seo?.title || `${prod.name} (${prod.brand.name})`,
      description: prod.seo?.description || prod.shortDescription || prod.name,
      canonicalPath,
      ogType: 'product',
      ogImage: prod.seo?.ogImage || prod.mainImage.url,
      ogImageAlt: prod.mainImage.alt || prod.name,
    });

    const structuredData = buildProductSchema({
      product: prod,
      activePrice,
      activeSku,
      canonicalUrl,
      resolveUrl: (u) => this.seoService.resolveAbsoluteUrl(u),
    });

    const breadcrumbLd = buildBreadcrumbListSchema(
      this.breadcrumbs().map((item) => ({ name: item.label, url: item.route })),
      (path) => this.seoService.resolveAbsoluteUrl(path),
    );

    this.seoService.setStructuredData('product-ld', structuredData);
    this.seoService.setStructuredData('breadcrumb-ld', breadcrumbLd);
  }

  protected onVariantSelected(variant: ProductVariant): void {
    this.selectedVariant.set(variant);
    const prod = this.product();
    if (prod) {
      this.applyProductSeo(prod);
    }
  }

  protected goToCatalog(): void {
    void this.router.navigate(['/products']);
  }

  protected reloadPage(): void {
    const slug = this.route.snapshot.paramMap.get('slug') ?? '';
    void this.router.navigate(['/products', slug]);
  }
}
