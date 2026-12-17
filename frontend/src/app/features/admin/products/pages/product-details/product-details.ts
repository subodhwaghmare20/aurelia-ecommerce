import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { PlatformService } from '../../../../../core/services/platform.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type {
  AdminProductDetail,
  AdminProductStatusAction,
} from '../../models/admin-product.model';
import { AdminProductService } from '../../services/admin-product.service';

@Component({
  selector: 'app-admin-product-details-page',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    RouterLink,
    HasPermissionDirective,
    AdminLayoutComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Products" pageTitle="Product Overview">
      <div class="admin-page">
        <div class="admin-page__intro">
          <a routerLink="/admin/products" class="admin-btn admin-btn--secondary">
            ← Back to Products
          </a>
          @if (product(); as prod) {
            <div class="admin-page__quick-links">
              @if (prod.publicationStatus === 'published') {
                <a
                  [routerLink]="['/products', prod.slug]"
                  target="_blank"
                  class="admin-btn admin-btn--secondary"
                >
                  Storefront Preview ↗
                </a>
              }
              <a
                *appHasPermission="['products:update', 'products:manage']; mode: 'any'"
                [routerLink]="['/admin/products/edit', prod.id]"
                class="admin-btn admin-btn--primary"
              >
                Edit Product
              </a>
              <button
                *appHasPermission="['products:create', 'products:manage']; mode: 'any'"
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="duplicate(prod)"
              >
                Duplicate
              </button>
              @if (prod.publicationStatus === 'published') {
                <button
                  *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="changeStatus(prod, 'unpublish')"
                >
                  Unpublish
                </button>
              } @else if (!prod.isArchived) {
                <button
                  *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="changeStatus(prod, 'publish')"
                >
                  Publish
                </button>
              }
            </div>
          }
        </div>

        @if (loading()) {
          <div class="admin-skeleton-card"></div>
        } @else if (errorMessage(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
        } @else if (product(); as prod) {
          <div class="admin-split-grid">
            <article class="admin-panel">
              <header class="admin-panel__header">
                <div>
                  <h2 class="admin-panel__title">{{ prod.name }}</h2>
                  <p class="admin-panel__subtitle">
                    SKU <code>{{ prod.sku }}</code> · Slug <code>/{{ prod.slug }}</code>
                  </p>
                </div>
                <span class="admin-status-pill" [attr.data-status]="prod.status">
                  {{ prod.status }} · {{ prod.publicationStatus }}
                </span>
              </header>

              <div class="admin-detail-gallery">
                <img
                  [src]="prod.mainImage.url"
                  [alt]="prod.mainImage.alt"
                  class="admin-detail-hero"
                />
                <div class="admin-detail-thumbs">
                  @for (img of prod.galleryImages; track img.url) {
                    <img [src]="img.url" [alt]="img.alt" class="admin-prod-thumb" />
                  }
                </div>
              </div>

              <p>{{ prod.shortDescription }}</p>
              <p class="admin-cell-sub">{{ prod.fullDescription }}</p>
            </article>

            <article class="admin-panel">
              <header class="admin-panel__header">
                <h3 class="admin-panel__title">Commercial & Lifecycle Summary</h3>
                @if (prod.hasHistoricalOrders) {
                  <span class="admin-panel__pill">Order-referenced (Delete -> Soft Archive)</span>
                }
              </header>

              <dl class="admin-signal-list">
                <div>
                  <dt>Selling Price</dt>
                  <dd>{{ prod.pricing.sellingPrice | currency: 'INR' : 'symbol' : '1.0-2' }}</dd>
                </div>
                <div>
                  <dt>MRP</dt>
                  <dd>{{ prod.pricing.originalPrice | currency: 'INR' : 'symbol' : '1.0-2' }}</dd>
                </div>
                <div>
                  <dt>Discount</dt>
                  <dd>{{ prod.pricing.discountPercentage }}%</dd>
                </div>
                @if (prod.pricing.costPrice !== undefined && prod.pricing.costPrice !== null) {
                  <div>
                    <dt>Cost Price (Restricted)</dt>
                    <dd>{{ prod.pricing.costPrice | currency: 'INR' : 'symbol' : '1.0-2' }}</dd>
                  </div>
                }
                <div>
                  <dt>Stock Snapshot</dt>
                  <dd>{{ prod.stockCount }} ({{ prod.availability }})</dd>
                </div>
                <div>
                  <dt>Category / Brand</dt>
                  <dd>{{ prod.category.name }} / {{ prod.brand.name }}</dd>
                </div>
                <div>
                  <dt>Updated</dt>
                  <dd>{{ prod.updatedAt | date: 'medium' }}</dd>
                </div>
              </dl>

              <h4>Variants ({{ prod.variants.length }})</h4>
              @if (prod.variants.length === 0) {
                <p class="admin-cell-sub">Single SKU configuration.</p>
              } @else {
                <div class="admin-table-scroll">
                  <table class="admin-table">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Attributes</th>
                        <th>Price Override</th>
                        <th>Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (v of prod.variants; track v.variantSku) {
                        <tr>
                          <td>
                            <code>{{ v.variantSku }}</code>
                          </td>
                          <td>{{ v.variantName || (v.attributes | json) }}</td>
                          <td>{{ v.priceOverride ?? prod.pricing.sellingPrice }}</td>
                          <td>{{ v.stockQuantity }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </article>
          </div>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminProductDetailsPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(AdminProductService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly product = signal<AdminProductDetail | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Admin Product Details | Aurelia Commerce',
      description: 'Inspect catalog product commercial details.',
      canonicalPath: '/admin/products',
      robots: 'noindex, nofollow',
    });

    const id = this.route.snapshot.paramMap.get('productId') ?? '';
    if (this.platformService.isBrowser && id) {
      this.loadProduct(id);
    }
  }

  private loadProduct(id: string): void {
    this.loading.set(true);
    this.productService
      .getProductById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.product.set(data);
          this.loading.set(false);
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to load product.');
        },
      });
  }

  protected changeStatus(prod: AdminProductDetail, action: AdminProductStatusAction): void {
    this.productService
      .updateStatus(prod.id, action)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.product.set(updated),
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Failed to update status.'),
      });
  }

  protected duplicate(prod: AdminProductDetail): void {
    this.productService
      .duplicateProduct(prod.id, { copyImages: true }, `dup-${prod.id}-${Date.now()}`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dup) => void this.router.navigate(['/admin/products/edit', dup.id]),
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Failed to duplicate product.'),
      });
  }
}
