import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { PermissionService } from '../../../../../core/authorization/services/permission.service';
import { AuthService } from '../../../../../core/services/auth.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminStatCardComponent } from '../../../shared/admin-stat-card';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type {
  AdminWarehouse,
  InventoryItemRecord,
  InventorySummary,
  PaginationMeta,
  StockHealthStatus,
} from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-dashboard-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AdminLayoutComponent,
    AdminStatCardComponent,
    InventorySubnavComponent,
    HasPermissionDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Inventory Control"
      pageSubtitle="Live multi-warehouse stock ledger, reservations, thresholds, and storefront synchronization."
    >
      <app-inventory-subnav />

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (summary(); as s) {
        <section class="admin-kpi-grid" aria-label="Inventory summary metrics">
          <app-admin-stat-card label="Tracked Warehouse SKUs" [value]="s.totalSkus" />
          <app-admin-stat-card
            label="Physical Stock"
            [value]="s.totalUnitsPhysical"
            tone="accent"
          />
          <app-admin-stat-card
            label="Reserved Units"
            [value]="s.totalUnitsReserved"
            tone="warning"
          />
          <app-admin-stat-card
            label="Available to Sell"
            [value]="s.totalUnitsAvailable"
            tone="success"
          />
          <app-admin-stat-card label="Low Stock Alerts" [value]="s.lowStockCount" tone="warning" />
          <app-admin-stat-card label="Out of Stock" [value]="s.outOfStockCount" tone="danger" />
          <app-admin-stat-card label="Active Warehouses" [value]="s.activeWarehousesCount" />
          <app-admin-stat-card
            label="Pending Transfers"
            [value]="s.pendingTransfersCount"
            tone="accent"
          />
        </section>
      }

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search SKU or product name…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="page.set(1); loadInventory()"
          />
          <select
            class="admin-select"
            [ngModel]="warehouseId()"
            (ngModelChange)="warehouseId.set($event); page.set(1); loadInventory()"
            aria-label="Filter by warehouse"
          >
            <option value="">All Warehouses</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
          <select
            class="admin-select"
            [ngModel]="stockStatus()"
            (ngModelChange)="stockStatus.set($event); page.set(1); loadInventory()"
            aria-label="Filter by stock health"
          >
            <option value="all">All Stock Levels</option>
            <option value="healthy">Healthy Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            (click)="page.set(1); loadInventory()"
          >
            Filter
          </button>
        </div>

        <a
          *appHasPermission="['inventory:receive', 'inventory:manage']; mode: 'any'"
          routerLink="/admin/inventory/receive"
          class="admin-btn admin-btn--primary"
        >
          + Receive Stock
        </a>
      </div>

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading warehouse inventory…</p>
        } @else if (items().length === 0) {
          <p class="admin-muted">
            No warehouse inventory allocations match your filters. Use "Receive Stock" to allocate
            units to a warehouse.
          </p>
        } @else {
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Warehouse</th>
                  <th>Physical</th>
                  <th>Reserved</th>
                  <th>Available</th>
                  <th>Reorder Level</th>
                  <th>Health</th>
                  @if (canViewCost()) {
                    <th>Last Cost</th>
                  }
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (item of items(); track item.id) {
                  <tr>
                    <td>
                      <code>{{ item.sku }}</code>
                      @if (item.variantSku) {
                        <div class="admin-muted admin-text-xs">Variant SKU</div>
                      }
                    </td>
                    <td>
                      <strong>{{ item.productName }}</strong>
                    </td>
                    <td>
                      {{ item.warehouseName }}
                      <div class="admin-muted admin-text-xs">
                        {{ item.warehouseCode }}
                        @if (item.warehouseStatus === 'inactive') {
                          · Inactive
                        }
                      </div>
                    </td>
                    <td>{{ item.physicalStock }}</td>
                    <td>{{ item.reservedStock }}</td>
                    <td>
                      <strong>{{ item.availableToSell }}</strong>
                    </td>
                    <td>
                      {{ item.reorderLevel }}
                      @if (item.maxStockLevel !== null) {
                        <span class="admin-muted admin-text-xs">
                          / max {{ item.maxStockLevel }}</span
                        >
                      }
                    </td>
                    <td>
                      @switch (item.lowStockStatus) {
                        @case ('out_of_stock') {
                          <span class="admin-badge admin-badge--danger">Out of Stock</span>
                        }
                        @case ('low_stock') {
                          <span class="admin-badge admin-badge--warning">Low Stock</span>
                        }
                        @case ('healthy') {
                          <span class="admin-badge admin-badge--success">Healthy</span>
                        }
                      }
                    </td>
                    @if (canViewCost()) {
                      <td>
                        {{ item.lastCostPrice !== null ? '₹' + item.lastCostPrice : '—' }}
                      </td>
                    }
                    <td>
                      <div class="admin-row-actions">
                        <button
                          *appHasPermission="
                            ['inventory:manage_thresholds', 'inventory:manage'];
                            mode: 'any'
                          "
                          type="button"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                          (click)="openThresholdModal(item)"
                        >
                          Thresholds
                        </button>
                        <a
                          *appHasPermission="
                            ['inventory:adjust', 'stock:adjust', 'inventory:manage'];
                            mode: 'any'
                          "
                          routerLink="/admin/inventory/adjustments"
                          [queryParams]="{
                            productId: item.productId,
                            variantSku: item.variantSku || '',
                            warehouseId: item.warehouseId,
                          }"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                        >
                          Adjust
                        </a>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (pagination(); as pag) {
            <div class="admin-pagination">
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="pag.page <= 1"
                (click)="page.set(pag.page - 1); loadInventory()"
              >
                Previous
              </button>
              <span class="admin-muted">Page {{ pag.page }} of {{ pag.totalPages }}</span>
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="pag.page >= pag.totalPages"
                (click)="page.set(pag.page + 1); loadInventory()"
              >
                Next
              </button>
            </div>
          }
        }
      </section>

      @if (thresholdTarget(); as target) {
        <div
          class="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit thresholds"
        >
          <div class="admin-modal">
            <h3>Stock Thresholds — {{ target.sku }}</h3>
            <p class="admin-muted">{{ target.productName }} ({{ target.warehouseName }})</p>
            <label class="admin-field">
              <span>Reorder Level *</span>
              <input
                type="number"
                min="0"
                class="admin-input"
                [ngModel]="editReorderLevel()"
                (ngModelChange)="editReorderLevel.set($event)"
              />
            </label>
            <label class="admin-field">
              <span>Max Stock Capacity (optional)</span>
              <input
                type="number"
                min="0"
                class="admin-input"
                [ngModel]="editMaxStockLevel()"
                (ngModelChange)="editMaxStockLevel.set($event)"
              />
            </label>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="thresholdTarget.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--primary"
                [disabled]="savingThresholds()"
                (click)="saveThresholds()"
              >
                {{ savingThresholds() ? 'Saving…' : 'Update Thresholds' }}
              </button>
            </div>
          </div>
        </div>
      }
    </app-admin-layout>
  `,
})
export class AdminInventoryDashboardPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly permissionService = inject(PermissionService);
  private readonly authService = inject(AuthService);

  protected readonly summary = signal<InventorySummary | null>(null);
  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly items = signal<readonly InventoryItemRecord[]>([]);
  protected readonly pagination = signal<PaginationMeta | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);

  protected readonly search = signal('');
  protected readonly warehouseId = signal('');
  protected readonly stockStatus = signal<'all' | StockHealthStatus>('all');
  protected readonly page = signal(1);

  protected readonly thresholdTarget = signal<InventoryItemRecord | null>(null);
  protected readonly editReorderLevel = signal(10);
  protected readonly editMaxStockLevel = signal<number | null>(null);
  protected readonly savingThresholds = signal(false);

  protected readonly canViewCost = computed(() =>
    this.permissionService.hasPermission(
      this.authService.user()?.permissions ?? [],
      'inventory:view_cost',
    ),
  );

  public ngOnInit(): void {
    this.loadSummaryAndWarehouses();
    this.loadInventory();
  }

  protected loadSummaryAndWarehouses(): void {
    this.inventoryService.getSummary().subscribe({
      next: (s) => this.summary.set(s),
    });
    this.inventoryService.listWarehouses('all').subscribe({
      next: (w) => this.warehouses.set(w),
    });
  }

  protected loadInventory(): void {
    this.loading.set(true);
    this.error.set(null);
    this.inventoryService
      .listInventory({
        search: this.search(),
        warehouseId: this.warehouseId(),
        stockStatus: this.stockStatus(),
        page: this.page(),
        limit: 25,
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.pagination.set(res.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading inventory.');
          this.loading.set(false);
        },
      });
  }

  protected openThresholdModal(item: InventoryItemRecord): void {
    this.thresholdTarget.set(item);
    this.editReorderLevel.set(item.reorderLevel);
    this.editMaxStockLevel.set(item.maxStockLevel);
  }

  protected saveThresholds(): void {
    const target = this.thresholdTarget();
    if (!target) return;
    this.savingThresholds.set(true);
    this.error.set(null);
    const maxVal =
      this.editMaxStockLevel() === null || String(this.editMaxStockLevel()) === ''
        ? null
        : Number(this.editMaxStockLevel());
    this.inventoryService
      .updateThresholds(target.id, {
        reorderLevel: Number(this.editReorderLevel()) || 0,
        maxStockLevel: maxVal,
      })
      .subscribe({
        next: (updated) => {
          this.savingThresholds.set(false);
          this.thresholdTarget.set(null);
          this.feedback.set(`Updated thresholds for ${updated.sku}.`);
          this.loadSummaryAndWarehouses();
          this.loadInventory();
        },
        error: (err) => {
          this.savingThresholds.set(false);
          this.error.set(err?.error?.message ?? 'Failed updating thresholds.');
        },
      });
  }
}
