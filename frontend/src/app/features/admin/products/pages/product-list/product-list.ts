import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import type {
  ApiBrand,
  ApiCategory,
  ProductAvailabilityFilter,
} from '../../../../../core/models/catalog.model';
import { BrandService } from '../../../../../core/services/brand.service';
import { CategoryService } from '../../../../../core/services/category.service';
import { PlatformService } from '../../../../../core/services/platform.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { ProductTableComponent } from '../../components/product-table/product-table';
import type {
  AdminProductListItem,
  AdminProductPagination,
  AdminProductSortOption,
  AdminProductStatusAction,
  BulkProductActionType,
  ProductStatus,
} from '../../models/admin-product.model';
import { AdminProductService } from '../../services/admin-product.service';

@Component({
  selector: 'app-admin-product-list-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    HasPermissionDirective,
    AdminLayoutComponent,
    ProductTableComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Products" pageTitle="Product Catalog Management">
      <div class="admin-page">
        <div class="admin-page__intro">
          <p class="admin-page__lead">
            Manage catalog listings, pricing rules, product galleries, specs, variants, and
            publication visibility.
          </p>
          <a
            *appHasPermission="['products:create', 'products:manage']; mode: 'any'"
            routerLink="/admin/products/create"
            class="admin-btn admin-btn--primary"
          >
            + New Product
          </a>
        </div>

        <section class="admin-date-filter" aria-label="Product catalog filters">
          <div class="admin-date-filter__controls">
            <label class="admin-field-inline">
              <span>Search</span>
              <input
                type="search"
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
                (keyup.enter)="applyFilters()"
                placeholder="Name, SKU, or slug…"
              />
            </label>

            <label class="admin-field-inline">
              <span>Category</span>
              <select
                [ngModel]="categoryId()"
                (ngModelChange)="categoryId.set($event); applyFilters()"
              >
                <option value="">All categories</option>
                @for (c of categories(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </label>

            <label class="admin-field-inline">
              <span>Brand</span>
              <select [ngModel]="brandId()" (ngModelChange)="brandId.set($event); applyFilters()">
                <option value="">All brands</option>
                @for (b of brands(); track b.id) {
                  <option [value]="b.id">{{ b.name }}</option>
                }
              </select>
            </label>

            <label class="admin-field-inline">
              <span>Status</span>
              <select [ngModel]="status()" (ngModelChange)="status.set($event); applyFilters()">
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="out_of_stock">Out of stock</option>
                <option value="archived">Archived</option>
              </select>
            </label>

            <label class="admin-field-inline">
              <span>Availability</span>
              <select
                [ngModel]="availability()"
                (ngModelChange)="availability.set($event); applyFilters()"
              >
                <option value="">Any</option>
                <option value="in_stock">In stock</option>
                <option value="limited_stock">Limited stock</option>
                <option value="out_of_stock">Out of stock</option>
              </select>
            </label>

            <label class="admin-field-inline">
              <span>Min Price</span>
              <input
                type="number"
                min="0"
                [ngModel]="minPrice()"
                (ngModelChange)="minPrice.set($event)"
                placeholder="0"
              />
            </label>

            <label class="admin-field-inline">
              <span>Max Price</span>
              <input
                type="number"
                min="0"
                [ngModel]="maxPrice()"
                (ngModelChange)="maxPrice.set($event)"
                placeholder="Any"
              />
            </label>

            <label class="admin-field-inline">
              <span>Created After</span>
              <input
                type="date"
                [ngModel]="createdFrom()"
                (ngModelChange)="createdFrom.set($event); applyFilters()"
              />
            </label>

            <label class="admin-field-inline">
              <span>Sort</span>
              <select [ngModel]="sort()" (ngModelChange)="sort.set($event); applyFilters()">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="name_asc">Name: A to Z</option>
                <option value="name_desc">Name: Z to A</option>
              </select>
            </label>

            <button type="button" class="admin-btn admin-btn--secondary" (click)="applyFilters()">
              Apply
            </button>
            <button type="button" class="admin-btn admin-btn--ghost" (click)="resetFilters()">
              Reset
            </button>
          </div>
        </section>

        @if (selectedIds().length > 0) {
          <section class="admin-bulk-bar" aria-label="Bulk actions">
            <span
              ><strong>{{ selectedIds().length }}</strong> selected</span
            >
            <div class="admin-bulk-bar__actions">
              <button
                *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="confirmBulkAction('publish')"
              >
                Publish Selected
              </button>
              <button
                *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="confirmBulkAction('unpublish')"
              >
                Unpublish Selected
              </button>
              <button
                *appHasPermission="['products:archive', 'products:manage']; mode: 'any'"
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="confirmBulkAction('archive')"
              >
                Archive Selected
              </button>
              <button
                *appHasPermission="['products:delete', 'products:manage']; mode: 'any'"
                type="button"
                class="admin-btn admin-btn--danger-ghost"
                (click)="confirmBulkAction('delete')"
              >
                Delete / Preserve
              </button>
            </div>
          </section>
        }

        @if (feedbackMessage(); as note) {
          <div class="admin-alert admin-alert--info" role="status">{{ note }}</div>
        }
        @if (errorMessage(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
        }

        <section class="admin-panel">
          <app-product-table
            [products]="products()"
            [pagination]="pagination()"
            [loading]="loading()"
            [selectedIds]="selectedIds()"
            (toggleSelectAll)="onToggleSelectAll($event)"
            (toggleRow)="onToggleRow($event)"
            (pageChange)="onPageChange($event)"
            (duplicateClicked)="onDuplicate($event)"
            (statusActionClicked)="onStatusAction($event)"
            (deleteClicked)="pendingDelete.set($event)"
          />
        </section>

        @if (pendingDelete(); as target) {
          <div
            class="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="del-title"
          >
            <div class="admin-modal">
              <h3 id="del-title">Confirm Product Removal</h3>
              <p>
                Remove <strong>{{ target.name }}</strong> ({{ target.sku }})? If historical customer
                orders reference this product, it will be safely archived instead of permanently
                deleted so order records remain intact.
              </p>
              <div class="admin-modal__actions">
                <button
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="pendingDelete.set(null)"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--primary"
                  (click)="executeDelete(target)"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        }

        @if (pendingBulkAction(); as bulkType) {
          <div
            class="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-title"
          >
            <div class="admin-modal">
              <h3 id="bulk-title">Confirm Bulk {{ bulkType | titlecase }}</h3>
              <p>
                Apply <strong>{{ bulkType }}</strong> to {{ selectedIds().length }} selected
                product(s)?
              </p>
              <div class="admin-modal__actions">
                <button
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="pendingBulkAction.set(null)"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--primary"
                  (click)="executeBulkAction(bulkType)"
                >
                  Proceed
                </button>
              </div>
            </div>
          </div>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminProductListPage implements OnInit {
  private readonly productService = inject(AdminProductService);
  private readonly categoryService = inject(CategoryService);
  private readonly brandService = inject(BrandService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly categories = signal<readonly ApiCategory[]>([]);
  protected readonly brands = signal<readonly ApiBrand[]>([]);
  protected readonly products = signal<readonly AdminProductListItem[]>([]);
  protected readonly pagination = signal<AdminProductPagination | null>(null);

  protected readonly page = signal<number>(1);
  protected readonly search = signal<string>('');
  protected readonly categoryId = signal<string>('');
  protected readonly brandId = signal<string>('');
  protected readonly status = signal<ProductStatus | ''>('');
  protected readonly availability = signal<ProductAvailabilityFilter | ''>('');
  protected readonly minPrice = signal<number | null>(null);
  protected readonly maxPrice = signal<number | null>(null);
  protected readonly createdFrom = signal<string>('');
  protected readonly sort = signal<AdminProductSortOption>('newest');

  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly feedbackMessage = signal<string | null>(null);
  protected readonly selectedIds = signal<string[]>([]);
  protected readonly pendingDelete = signal<AdminProductListItem | null>(null);
  protected readonly pendingBulkAction = signal<BulkProductActionType | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Admin Products | Aurelia Commerce',
      description: 'Manage products, variants, pricing, and image galleries.',
      canonicalPath: '/admin/products',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.categoryService
        .getCategoryTree()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (c) => this.categories.set(c) });
      this.brandService
        .getBrands()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (b) => this.brands.set(b) });
      this.loadProducts();
    }
  }

  protected applyFilters(): void {
    this.page.set(1);
    this.loadProducts();
  }

  protected resetFilters(): void {
    this.search.set('');
    this.categoryId.set('');
    this.brandId.set('');
    this.status.set('');
    this.availability.set('');
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.createdFrom.set('');
    this.sort.set('newest');
    this.page.set(1);
    this.loadProducts();
  }

  protected onPageChange(nextPage: number): void {
    this.page.set(nextPage);
    this.loadProducts();
  }

  protected loadProducts(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.productService
      .listProducts({
        page: this.page(),
        limit: 12,
        sort: this.sort(),
        search: this.search(),
        categoryId: this.categoryId(),
        brandId: this.brandId(),
        status: this.status(),
        availability: this.availability(),
        minPrice: this.minPrice(),
        maxPrice: this.maxPrice(),
        createdFrom: this.createdFrom(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.products.set(res.products);
          this.pagination.set(res.pagination);
          this.selectedIds.set([]);
          this.loading.set(false);
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to load catalog products.');
        },
      });
  }

  protected onToggleSelectAll(checked: boolean): void {
    this.selectedIds.set(checked ? this.products().map((p) => p.id) : []);
  }

  protected onToggleRow(id: string): void {
    const cur = this.selectedIds();
    this.selectedIds.set(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  }

  protected onDuplicate(product: AdminProductListItem): void {
    this.errorMessage.set(null);
    const idemp = `dup-${product.id}-${Date.now()}`;
    this.productService
      .duplicateProduct(product.id, { copyImages: true }, idemp)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dup) => {
          this.feedbackMessage.set(`Duplicated "${product.name}" as draft SKU ${dup.sku}.`);
          void this.router.navigate(['/admin/products/edit', dup.id]);
        },
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Product duplication failed.'),
      });
  }

  protected onStatusAction(ev: {
    product: AdminProductListItem;
    action: AdminProductStatusAction;
  }): void {
    this.errorMessage.set(null);
    this.productService
      .updateStatus(ev.product.id, ev.action)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.feedbackMessage.set(`Product "${updated.name}" updated (${updated.status}).`);
          this.loadProducts();
        },
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Could not update product status.'),
      });
  }

  protected executeDelete(product: AdminProductListItem): void {
    this.pendingDelete.set(null);
    this.errorMessage.set(null);
    this.productService
      .deleteProduct(product.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.feedbackMessage.set(outcome.message);
          this.loadProducts();
        },
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Delete operation failed.'),
      });
  }

  protected confirmBulkAction(action: BulkProductActionType): void {
    this.pendingBulkAction.set(action);
  }

  protected executeBulkAction(action: BulkProductActionType): void {
    const ids = [...this.selectedIds()];
    this.pendingBulkAction.set(null);
    if (ids.length === 0) return;

    this.productService
      .bulkAction(ids, action)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.feedbackMessage.set(
            `Bulk ${res.action} finished for ${res.processedCount} product(s).` +
              (res.archivedInsteadOfDeleted > 0
                ? ` (${res.archivedInsteadOfDeleted} archived to preserve order history.)`
                : ''),
          );
          this.loadProducts();
        },
        error: (err: { error?: { message?: string } }) =>
          this.errorMessage.set(err?.error?.message ?? 'Bulk operation failed.'),
      });
  }
}
