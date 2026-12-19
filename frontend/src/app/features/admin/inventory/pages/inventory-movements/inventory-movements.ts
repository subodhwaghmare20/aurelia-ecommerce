import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { PermissionService } from '../../../../../core/authorization/services/permission.service';
import { AuthService } from '../../../../../core/services/auth.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type {
  AdminWarehouse,
  InventoryMovementRecord,
  InventoryMovementType,
  PaginationMeta,
} from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-movements-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, InventorySubnavComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Inventory Movement Ledger"
      pageSubtitle="Immutable, append-only audit trail of receipts, order deductions, cancellations, transfers, and adjustments."
    >
      <app-inventory-subnav />

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search SKU, order #, or reason…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="page.set(1); loadMovements()"
          />
          <select
            class="admin-select"
            [ngModel]="warehouseId()"
            (ngModelChange)="warehouseId.set($event); page.set(1); loadMovements()"
          >
            <option value="">All Warehouses</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
          <select
            class="admin-select"
            [ngModel]="movementType()"
            (ngModelChange)="movementType.set($event); page.set(1); loadMovements()"
          >
            <option value="all">All Movement Types</option>
            <option value="opening_stock">Opening Stock</option>
            <option value="stock_received">Stock Received</option>
            <option value="stock_adjustment">Stock Adjustment</option>
            <option value="stock_damaged">Stock Damaged</option>
            <option value="stock_returned">Stock Returned</option>
            <option value="stock_reserved">Stock Reserved</option>
            <option value="stock_released">Stock Released</option>
            <option value="stock_transferred_out">Transferred Out</option>
            <option value="stock_transferred_in">Transferred In</option>
            <option value="order_deduction">Order Deduction</option>
            <option value="cancellation_restoration">Cancellation Restoration</option>
          </select>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            (click)="page.set(1); loadMovements()"
          >
            Filter
          </button>
        </div>

        <button
          *appHasPermission="
            ['inventory_movements:read', 'reports:export', 'inventory:manage'];
            mode: 'any'
          "
          type="button"
          class="admin-btn admin-btn--secondary"
          [disabled]="exporting()"
          (click)="downloadCsv()"
        >
          {{ exporting() ? 'Exporting…' : 'Export CSV' }}
        </button>
      </div>

      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading immutable movement ledger…</p>
        } @else if (movements().length === 0) {
          <p class="admin-muted">No inventory movements match these filters.</p>
        } @else {
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>SKU / Product</th>
                  <th>Warehouse</th>
                  <th>Type</th>
                  <th>Delta</th>
                  <th>Before → After</th>
                  <th>Reference / Reason</th>
                  @if (canViewCost()) {
                    <th>Unit Cost</th>
                  }
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                @for (m of movements(); track m.id) {
                  <tr>
                    <td class="admin-text-xs">{{ m.createdAt.slice(0, 19).replace('T', ' ') }}</td>
                    <td>
                      <code>{{ m.sku }}</code>
                      <div class="admin-muted admin-text-xs">{{ m.productName }}</div>
                    </td>
                    <td>
                      {{
                        m.warehouseCode ? m.warehouseName + ' (' + m.warehouseCode + ')' : 'Catalog'
                      }}
                    </td>
                    <td>
                      <span class="admin-badge">{{ m.movementType }}</span>
                    </td>
                    <td>
                      <strong [class]="m.quantityDelta >= 0 ? 'admin-text-ok' : 'admin-text-err'">
                        {{ m.quantityDelta >= 0 ? '+' + m.quantityDelta : m.quantityDelta }}
                      </strong>
                    </td>
                    <td>
                      {{ m.previousStock }} → <strong>{{ m.newStock }}</strong>
                    </td>
                    <td>
                      @if (m.orderNumber) {
                        <code>{{ m.orderNumber }}</code>
                      }
                      <span>{{ m.reason || m.referenceType }}</span>
                    </td>
                    @if (canViewCost()) {
                      <td>{{ m.unitCost !== null ? '₹' + m.unitCost : '—' }}</td>
                    }
                    <td>{{ m.createdByName || 'System' }}</td>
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
                (click)="page.set(pag.page - 1); loadMovements()"
              >
                Previous
              </button>
              <span class="admin-muted">Page {{ pag.page }} of {{ pag.totalPages }}</span>
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="pag.page >= pag.totalPages"
                (click)="page.set(pag.page + 1); loadMovements()"
              >
                Next
              </button>
            </div>
          }
        }
      </section>
    </app-admin-layout>
  `,
})
export class AdminInventoryMovementsPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly permissionService = inject(PermissionService);
  private readonly authService = inject(AuthService);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly movements = signal<readonly InventoryMovementRecord[]>([]);
  protected readonly pagination = signal<PaginationMeta | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly search = signal('');
  protected readonly warehouseId = signal('');
  protected readonly movementType = signal<'all' | InventoryMovementType>('all');
  protected readonly page = signal(1);

  protected readonly canViewCost = computed(() =>
    this.permissionService.hasPermission(
      this.authService.user()?.permissions ?? [],
      'inventory:view_cost',
    ),
  );

  public ngOnInit(): void {
    this.inventoryService.listWarehouses('all').subscribe({
      next: (list) => this.warehouses.set(list),
    });
    this.loadMovements();
  }

  protected loadMovements(): void {
    this.loading.set(true);
    this.error.set(null);
    this.inventoryService
      .listMovements({
        search: this.search(),
        warehouseId: this.warehouseId(),
        movementType: this.movementType(),
        page: this.page(),
        limit: 25,
      })
      .subscribe({
        next: (res) => {
          this.movements.set(res.movements);
          this.pagination.set(res.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading movement ledger.');
          this.loading.set(false);
        },
      });
  }

  protected downloadCsv(): void {
    this.exporting.set(true);
    this.inventoryService
      .exportMovementsCsv({
        search: this.search(),
        warehouseId: this.warehouseId(),
        movementType: this.movementType(),
      })
      .subscribe({
        next: (blob) => {
          this.exporting.set(false);
          if (typeof document === 'undefined') return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `inventory-movements-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          this.exporting.set(false);
          this.error.set(err?.error?.message ?? 'Failed exporting movements CSV.');
        },
      });
  }
}
