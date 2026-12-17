import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import type { ApiBrand, ApiCategory, ApiProduct } from '../../core/models/catalog.model';
import { BrandService } from '../../core/services/brand.service';
import { CategoryService } from '../../core/services/category.service';
import { ProductService } from '../../core/services/product.service';
import { API_CONFIG } from '../../core/config/api.config';
import { buildOrganizationSchema, buildWebSiteSchema } from '../../core/services/seo-jsonld.util';
import { SeoService } from '../../core/services/seo.service';
import type { PublicPromotionOfferDto } from '../promotions/models/promotion.models';
import { PromotionService } from '../promotions/services/promotion.service';
import { EmptyState } from '../../shared/components/empty-state/empty-state';
import { ProductGridSkeleton } from '../../shared/components/product-grid-skeleton/product-grid-skeleton';
import { BestSellers } from './components/best-sellers/best-sellers';
import { BrandShowcase } from './components/brand-showcase/brand-showcase';
import { CategorySection } from './components/category-section/category-section';
import { DealsSection } from './components/deals-section/deals-section';
import { FeaturedProducts } from './components/featured-products/featured-products';
import { HeroBanner } from './components/hero-banner/hero-banner';
import { NewArrivals } from './components/new-arrivals/new-arrivals';
import { Newsletter } from './components/newsletter/newsletter';
import { PromotionalBanners } from './components/promotional-banners/promotional-banners';
import { ServiceBenefits } from './components/service-benefits/service-benefits';
import { TrendingProducts } from './components/trending-products/trending-products';
import { RecentlyViewedSection } from '../recently-viewed/components/recently-viewed-section/recently-viewed-section';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    HeroBanner,
    CategorySection,
    DealsSection,
    FeaturedProducts,
    TrendingProducts,
    PromotionalBanners,
    BestSellers,
    NewArrivals,
    BrandShowcase,
    ServiceBenefits,
    Newsletter,
    RecentlyViewedSection,
    ProductGridSkeleton,
    EmptyState,
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements OnInit {
  private readonly seoService = inject(SeoService);
  private readonly categoryService = inject(CategoryService);
  private readonly brandService = inject(BrandService);
  private readonly productService = inject(ProductService);
  private readonly promotionService = inject(PromotionService);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isLoading = signal(true);
  protected readonly categories = signal<readonly ApiCategory[]>([]);
  protected readonly brands = signal<readonly ApiBrand[]>([]);
  protected readonly activePromotions = signal<readonly PublicPromotionOfferDto[]>([]);
  protected readonly deals = signal<readonly ApiProduct[]>([]);
  protected readonly featured = signal<readonly ApiProduct[]>([]);
  protected readonly trending = signal<readonly ApiProduct[]>([]);
  protected readonly bestSellers = signal<readonly ApiProduct[]>([]);
  protected readonly newArrivals = signal<readonly ApiProduct[]>([]);

  protected readonly hasAnyProducts = computed(
    () =>
      this.deals().length > 0 ||
      this.featured().length > 0 ||
      this.trending().length > 0 ||
      this.bestSellers().length > 0 ||
      this.newArrivals().length > 0,
  );

  public ngOnInit(): void {
    const siteOrigin = this.seoService.getSiteOrigin();
    this.seoService.updateMetadata({
      title: 'Online Shopping for Electronics, Fashion & Home',
      description:
        'Shop curated electronics, mobiles, fashion, beauty, sports, and home & kitchen essentials with pan-India delivery and genuine brands.',
      canonicalPath: '/',
      ogImage: '/images/banners/hero-electronics.jpg',
      ogImageAlt: `${this.apiConfig.appName} featured electronics and lifestyle storefront`,
    });

    this.seoService.setStructuredData(
      'organization-ld',
      buildOrganizationSchema({
        name: this.apiConfig.appName,
        url: siteOrigin,
        logoUrl: this.seoService.resolveAbsoluteUrl('/favicon.ico'),
      }),
    );
    this.seoService.setStructuredData(
      'website-ld',
      buildWebSiteSchema({
        name: this.apiConfig.appName,
        url: siteOrigin,
      }),
    );

    this.loadHomepageCatalog();
  }

  private loadHomepageCatalog(): void {
    this.isLoading.set(true);

    forkJoin({
      categories: this.categoryService.getCategoryTree().pipe(catchError(() => of([]))),
      brands: this.brandService.getBrands().pipe(catchError(() => of([]))),
      dealsResult: this.productService
        .listProducts({ discount: true, sort: 'popularity', limit: 8 })
        .pipe(catchError(() => of(null))),
      featured: this.productService.getFeaturedProducts(4).pipe(catchError(() => of([]))),
      trending: this.productService.getTrendingProducts(4).pipe(catchError(() => of([]))),
      bestSellers: this.productService.getBestSellers(8).pipe(catchError(() => of([]))),
      newArrivals: this.productService.getNewArrivals(4).pipe(catchError(() => of([]))),
      promotions: this.promotionService.loadActivePromotions(true).pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        this.categories.set(data.categories);
        this.brands.set(data.brands);
        this.deals.set(data.dealsResult?.products ?? []);
        this.featured.set(data.featured);
        this.trending.set(data.trending);
        this.bestSellers.set(data.bestSellers);
        this.newArrivals.set(data.newArrivals);
        this.activePromotions.set(data.promotions);
        this.isLoading.set(false);
      });
  }

  protected browseCatalog(): void {
    void this.router.navigate(['/products']);
  }
}
