import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminEmptyStateComponent } from '../../../shared/admin-empty-state';
import type {
  AdminProductListItem,
  AdminProductPagination,
  AdminProductStatusAction,
} from '../../models/admin-product.model';

@Component({
  selector: 'app-product-table',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink, HasPermissionDirective, AdminEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-table-shell">
      @if (loading()) {
        <div class="admin-skeleton-grid" aria-label="Loading products">
          @for (item of [1, 2, 3, 4]; track item) {
            <div class="admin-skeleton-card"></div>
          }
        </div>
      } @else if (products().length === 0) {
        <app-admin-empty-state
          title="No matching catalog products"
          description="Try clearing search filters or create a new catalog item."
        />
      } @else {
        <div class="admin-table-scroll">
          <table class="admin-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    [checked]="allSelected()"
                    (change)="toggleSelectAll.emit($any($event.target).checked)"
                    aria-label="Select all visible products"
                  />
                </th>
                <th>Product</th>
                <th>SKU</th>
                <th>Category / Brand</th>
                <th>Pricing</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Featured</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (p of products(); track p.id) {
                <tr>
                  <td>
                    <input
                      type="checkbox"
                      [checked]="isSelected(p.id)"
                      (change)="toggleRow.emit(p.id)"
                      [attr.aria-label]="'Select ' + p.name"
                    />
                  </td>
                  <td>
                    <div class="admin-prod-cell">
                      <img
                        [src]="p.mainImage.url"
                        [alt]="p.mainImage.alt"
                        class="admin-prod-thumb"
                      />
                      <div>
                        <a [routerLink]="['/admin/products', p.id]" class="admin-link-primary">
                          {{ p.name }}
                        </a>
                        <span class="admin-cell-sub">/{{ p.slug }}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <code>{{ p.sku }}</code>
                  </td>
                  <td>
                    <div>{{ p.category.name || 'Uncategorized' }}</div>
                    <span class="admin-cell-sub">{{ p.brand.name || 'Unbranded' }}</span>
                  </td>
                  <td>
                    <div class="admin-cell-primary">
                      {{ p.pricing.sellingPrice | currency: 'INR' : 'symbol' : '1.0-0' }}
                    </div>
                    <span class="admin-cell-sub">
                      MRP {{ p.pricing.originalPrice | currency: 'INR' : 'symbol' : '1.0-0' }}
                      @if (p.pricing.discountPercentage > 0) {
                        ({{ p.pricing.discountPercentage }}% off)
                      }
                    </span>
                  </td>
                  <td>
                    <span class="admin-status-pill" [attr.data-status]="p.availability">
                      {{ p.stockCount }} ({{ p.availability.replaceAll('_', ' ') }})
                    </span>
                  </td>
                  <td>
                    <span class="admin-status-pill" [attr.data-status]="p.status">
                      {{ p.status }} · {{ p.publicationStatus }}
                    </span>
                  </td>
                  <td>{{ p.isFeatured ? 'Yes' : 'No' }}</td>
                  <td>
                    <div>{{ p.updatedAt | date: 'mediumDate' }}</div>
                    <span class="admin-cell-sub"
                      >Created {{ p.createdAt | date: 'shortDate' }}</span
                    >
                  </td>
                  <td>
                    <div class="admin-row-actions">
                      <a
                        [routerLink]="['/admin/products', p.id]"
                        class="admin-btn admin-btn--ghost"
                      >
                        View
                      </a>
                      <a
                        *appHasPermission="['products:update', 'products:manage']; mode: 'any'"
                        [routerLink]="['/admin/products/edit', p.id]"
                        class="admin-btn admin-btn--ghost"
                      >
                        Edit
                      </a>
                      <button
                        *appHasPermission="['products:create', 'products:manage']; mode: 'any'"
                        type="button"
                        class="admin-btn admin-btn--ghost"
                        (click)="duplicateClicked.emit(p)"
                      >
                        Duplicate
                      </button>
                      @if (p.publicationStatus === 'published') {
                        <button
                          *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                          type="button"
                          class="admin-btn admin-btn--ghost"
                          (click)="statusActionClicked.emit({ product: p, action: 'unpublish' })"
                        >
                          Unpublish
                        </button>
                      } @else if (!p.isArchived) {
                        <button
                          *appHasPermission="['products:publish', 'products:manage']; mode: 'any'"
                          type="button"
                          class="admin-btn admin-btn--ghost"
                          (click)="statusActionClicked.emit({ product: p, action: 'publish' })"
                        >
                          Publish
                        </button>
                      }
                      @if (!p.isArchived) {
                        <button
                          *appHasPermission="['products:archive', 'products:manage']; mode: 'any'"
                          type="button"
                          class="admin-btn admin-btn--ghost"
                          (click)="statusActionClicked.emit({ product: p, action: 'archive' })"
                        >
                          Archive
                        </button>
                      }
                      <button
                        *appHasPermission="['products:delete', 'products:manage']; mode: 'any'"
                        type="button"
                        class="admin-btn admin-btn--danger-ghost"
                        (click)="deleteClicked.emit(p)"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (pagination(); as pg) {
          <nav class="admin-table-pagination" aria-label="Product catalog pagination">
            <span class="admin-table-pagination__info">
              Page {{ pg.currentPage }} of {{ pg.totalPages }} · {{ pg.totalProducts }} products
            </span>
            <div class="admin-table-pagination__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="!pg.hasPreviousPage"
                (click)="pageChange.emit(pg.currentPage - 1)"
              >
                Previous
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="!pg.hasNextPage"
                (click)="pageChange.emit(pg.currentPage + 1)"
              >
                Next
              </button>
            </div>
          </nav>
        }
      }
    </div>
  `,
})
export class ProductTableComponent {
  public readonly products = input<readonly AdminProductListItem[]>([]);
  public readonly pagination = input<AdminProductPagination | null>(null);
  public readonly loading = input<boolean>(false);
  public readonly selectedIds = input<readonly string[]>([]);

  public readonly toggleSelectAll = output<boolean>();
  public readonly toggleRow = output<string>();
  public readonly pageChange = output<number>();
  public readonly duplicateClicked = output<AdminProductListItem>();
  public readonly deleteClicked = output<AdminProductListItem>();
  public readonly statusActionClicked = output<{
    product: AdminProductListItem;
    action: AdminProductStatusAction;
  }>();

  protected isSelected(id: string): boolean {
    return this.selectedIds().includes(id);
  }

  protected allSelected(): boolean {
    const items = this.products();
    return items.length > 0 && items.every((p) => this.selectedIds().includes(p.id));
  }
}
