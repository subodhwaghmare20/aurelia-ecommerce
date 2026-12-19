import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { PermissionService } from '../../../../../core/authorization/services/permission.service';
import { AuthService } from '../../../../../core/services/auth.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminStatCardComponent } from '../../../shared/admin-stat-card';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import { AdminInventoryService } from '../../../inventory/services/admin-inventory.service';
import { AdminOrderTableComponent } from '../../components/order-table/order-table';
import type {
  AdminOrderListResponse,
  AdminOrderQueueBucket,
  AdminOrderSortOption,
} from '../../models/admin-orders.model';
import { AdminOrdersService } from '../../services/admin-orders.service';

@Component({
  selector: 'app-admin-order-list-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    RouterLinkActive,
    AdminLayoutComponent,
    AdminStatCardComponent,
    AdminOrderTableComponent,
    HasPermissionDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Orders"
      pageTitle="Order Management"
      pageSubtitle="Inspect paid orders, assign warehouses/managers, process fulfillment states, and export records."
    >
      <nav class="admin-subnav" aria-label="Order workflow queues">
        <a
          routerLink="/admin/orders"
          routerLinkActive="is-active"
          [routerLinkActiveOptions]="{ exact: true }"
          class="admin-subnav__link"
          >All Orders</a
        >
        <a
          routerLink="/admin/orders/pending"
          routerLinkActive="is-active"
          class="admin-subnav__link"
          >Pending / Confirmed</a
        >
        <a
          routerLink="/admin/orders/processing"
          routerLinkActive="is-active"
          class="admin-subnav__link"
          >Processing / Packed</a
        >
        <a
          routerLink="/admin/orders/shipped"
          routerLinkActive="is-active"
          class="admin-subnav__link"
          >Shipped / In Transit</a
        >
        <a
          routerLink="/admin/orders/cancelled"
          routerLinkActive="is-active"
          class="admin-subnav__link"
          >Cancelled / Requests</a
        >
        <a routerLink="/admin/shipments" routerLinkActive="is-active" class="admin-subnav__link"
          >Shipments Console</a
        >
      </nav>

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (data(); as result) {
        <section class="admin-kpi-grid" aria-label="Order queue metrics">
          <app-admin-stat-card label="Total Orders" [value]="result.summary.totalOrders" />
          <app-admin-stat-card
            label="Pending / Confirmed"
            [value]="result.summary.pendingCount"
            tone="warning"
          />
          <app-admin-stat-card
            label="Processing / Packed"
            [value]="result.summary.processingCount"
            tone="accent"
          />
          <app-admin-stat-card
            label="Shipped / Out"
            [value]="result.summary.shippedCount"
            tone="success"
          />
          <app-admin-stat-card
            label="Cancelled / Requests"
            [value]="result.summary.cancelledCount"
            tone="danger"
          />
        </section>
      }

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search order #, customer, email…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="page.set(1); loadOrders()"
          />
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); page.set(1); loadOrders()"
            aria-label="Filter by fulfillment status"
          >
            <option value="all">All Fulfillment Statuses</option>
            <option value="pending_confirmation">pending_confirmation</option>
            <option value="confirmed">confirmed</option>
            <option value="processing">processing</option>
            <option value="packed">packed</option>
            <option value="shipped">shipped</option>
            <option value="out_for_delivery">out_for_delivery</option>
            <option value="delivered">delivered</option>
            <option value="cancellation_requested">cancellation_requested</option>
            <option value="cancelled">cancelled</option>
          </select>
          <select
            class="admin-select"
            [ngModel]="paymentStatusFilter()"
            (ngModelChange)="paymentStatusFilter.set($event); page.set(1); loadOrders()"
            aria-label="Filter by payment status"
          >
            <option value="all">All Payment Statuses</option>
            <option value="captured">Captured</option>
            <option value="authorized">Authorized</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
            <option value="partially_refunded">Partially Refunded</option>
          </select>
          <select
            class="admin-select"
            [ngModel]="warehouseId()"
            (ngModelChange)="warehouseId.set($event); page.set(1); loadOrders()"
            aria-label="Filter by warehouse"
          >
            <option value="">All Warehouses</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
          <select
            class="admin-select"
            [ngModel]="sort()"
            (ngModelChange)="sort.set($event); page.set(1); loadOrders()"
            aria-label="Sort orders"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="highest_value">Highest Value</option>
            <option value="lowest_value">Lowest Value</option>
            <option value="recently_updated">Recently Updated</option>
          </select>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            (click)="page.set(1); loadOrders()"
          >
            Apply
          </button>
        </div>

        <button
          *appHasPermission="['orders.admin.read', 'reports:export', 'orders:manage']; mode: 'any'"
          type="button"
          class="admin-btn admin-btn--secondary"
          [disabled]="exporting()"
          (click)="downloadCsv()"
        >
          {{ exporting() ? 'Exporting…' : 'Export CSV' }}
        </button>
      </div>

      @if (selectedIds().size > 0) {
        <div
          *appHasPermission="['orders.admin.update', 'orders:update', 'orders:manage']; mode: 'any'"
          class="admin-bulk-bar"
          style="margin-bottom: 1rem"
        >
          <span
            ><strong>{{ selectedIds().size }}</strong> order(s) selected</span
          >
          <div class="admin-bulk-bar__actions">
            <select
              class="admin-select"
              [ngModel]="bulkTargetStatus()"
              (ngModelChange)="bulkTargetStatus.set($event)"
            >
              <option value="processing">Mark Processing</option>
              <option value="packed">Mark Packed</option>
              <option value="confirmed">Mark Confirmed</option>
            </select>
            <button
              type="button"
              class="admin-btn admin-btn--primary"
              [disabled]="bulkSaving()"
              (click)="applyBulk()"
            >
              Apply Bulk Update
            </button>
            <button type="button" class="admin-btn admin-btn--secondary" (click)="clearSelection()">
              Clear
            </button>
          </div>
        </div>
      }

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading orders…</p>
        } @else if (data(); as result) {
          <app-admin-order-table
            [orders]="result.orders"
            [showPhone]="canViewPhone()"
            [selectable]="canUpdateOrders()"
            [selectedIds]="selectedIds()"
            [allSelected]="allSelected()"
            (toggleRowRequested)="toggleSelection($event)"
            (toggleAllRequested)="toggleSelectAll()"
          />

          <div class="admin-pagination">
            <button
              type="button"
              class="admin-btn admin-btn--sm admin-btn--secondary"
              [disabled]="result.pagination.currentPage <= 1"
              (click)="page.set(result.pagination.currentPage - 1); loadOrders()"
            >
              Previous
            </button>
            <span class="admin-muted">
              Page {{ result.pagination.currentPage }} of {{ result.pagination.totalPages }}
            </span>
            <button
              type="button"
              class="admin-btn admin-btn--sm admin-btn--secondary"
              [disabled]="result.pagination.currentPage >= result.pagination.totalPages"
              (click)="page.set(result.pagination.currentPage + 1); loadOrders()"
            >
              Next
            </button>
          </div>
        }
      </section>
    </app-admin-layout>
  `,
})
export class AdminOrderListPage implements OnInit {
  private readonly ordersService = inject(AdminOrdersService);
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly permissionService = inject(PermissionService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  protected readonly data = signal<AdminOrderListResponse | null>(null);
  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly bulkSaving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);

  protected readonly queue = signal<AdminOrderQueueBucket>('all');
  protected readonly search = signal('');
  protected readonly statusFilter = signal('all');
  protected readonly paymentStatusFilter = signal('all');
  protected readonly warehouseId = signal('');
  protected readonly sort = signal<AdminOrderSortOption>('newest');
  protected readonly page = signal(1);

  protected readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly bulkTargetStatus = signal<'confirmed' | 'processing' | 'packed'>('processing');

  protected readonly canViewPhone = computed(() =>
    this.permissionService.hasPermission(
      this.authService.user()?.permissions ?? [],
      'customers:read',
    ),
  );
  protected readonly canUpdateOrders = computed(() =>
    this.permissionService.hasAnyPermission(this.authService.user()?.permissions ?? [], [
      'orders.admin.update',
      'orders:update',
      'orders:manage',
    ]),
  );
  protected readonly allSelected = computed(() => {
    const orders = this.data()?.orders ?? [];
    return orders.length > 0 && orders.every((o) => this.selectedIds().has(o.id));
  });

  public ngOnInit(): void {
    const q = this.route.snapshot.data['queue'] as AdminOrderQueueBucket | undefined;
    if (q) this.queue.set(q);

    this.inventoryService.listWarehouses('all').subscribe({
      next: (list) => this.warehouses.set(list),
    });
    this.loadOrders();
  }

  protected loadOrders(): void {
    this.loading.set(true);
    this.error.set(null);
    this.ordersService
      .listOrders({
        queue: this.queue(),
        search: this.search(),
        status: this.statusFilter(),
        paymentStatus: this.paymentStatusFilter(),
        warehouseId: this.warehouseId(),
        sort: this.sort(),
        page: this.page(),
        limit: 20,
      })
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading orders.');
          this.loading.set(false);
        },
      });
  }

  protected toggleSelection(id: string): void {
    const next = new Set(this.selectedIds());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selectedIds.set(next);
  }

  protected toggleSelectAll(): void {
    const orders = this.data()?.orders ?? [];
    if (this.allSelected()) {
      this.selectedIds.set(new Set());
    } else {
      this.selectedIds.set(new Set(orders.map((o) => o.id)));
    }
  }

  protected clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  protected applyBulk(): void {
    const ids = Array.from(this.selectedIds());
    if (ids.length === 0) return;
    this.bulkSaving.set(true);
    this.error.set(null);
    this.feedback.set(null);
    this.ordersService
      .bulkUpdateStatus({ orderIds: ids, nextStatus: this.bulkTargetStatus() })
      .subscribe({
        next: (res) => {
          this.bulkSaving.set(false);
          this.selectedIds.set(new Set());
          this.feedback.set(
            `Updated ${res.updatedIds.length} order(s). Skipped: ${res.skipped.length}.`,
          );
          this.loadOrders();
        },
        error: (err) => {
          this.bulkSaving.set(false);
          this.error.set(err?.error?.message ?? 'Bulk order update failed.');
        },
      });
  }

  protected downloadCsv(): void {
    this.exporting.set(true);
    this.ordersService
      .exportOrdersCsv({
        queue: this.queue(),
        search: this.search(),
        status: this.statusFilter(),
        paymentStatus: this.paymentStatusFilter(),
        warehouseId: this.warehouseId(),
        sort: this.sort(),
      })
      .subscribe({
        next: (blob) => {
          this.exporting.set(false);
          if (typeof document === 'undefined') return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `admin-orders-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          this.exporting.set(false);
          this.error.set(err?.error?.message ?? 'Failed exporting CSV.');
        },
      });
  }
}
