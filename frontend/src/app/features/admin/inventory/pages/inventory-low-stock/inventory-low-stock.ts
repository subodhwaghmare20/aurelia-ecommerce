import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type { AdminWarehouse, InventoryItemRecord } from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-low-stock-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AdminLayoutComponent,
    InventorySubnavComponent,
    HasPermissionDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Low Stock & Reorder Alerts"
      pageSubtitle="SKUs whose available-to-sell stock has reached or dropped below configured reorder levels."
    >
      <app-inventory-subnav />

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search SKU or product…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="loadLowStock()"
          />
          <select
            class="admin-select"
            [ngModel]="warehouseId()"
            (ngModelChange)="warehouseId.set($event); loadLowStock()"
          >
            <option value="">All Warehouses</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
          <button type="button" class="admin-btn admin-btn--secondary" (click)="loadLowStock()">
            Refresh
          </button>
        </div>
      </div>

      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Checking inventory thresholds…</p>
        } @else if (items().length === 0) {
          <p class="admin-muted">All tracked SKUs are above their reorder thresholds.</p>
        } @else {
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Warehouse</th>
                  <th>Available</th>
                  <th>Reorder Level</th>
                  <th>Urgency</th>
                  <th>Replenish</th>
                </tr>
              </thead>
              <tbody>
                @for (item of items(); track item.id) {
                  <tr>
                    <td>
                      <code>{{ item.sku }}</code>
                    </td>
                    <td>
                      <strong>{{ item.productName }}</strong>
                    </td>
                    <td>{{ item.warehouseName }} ({{ item.warehouseCode }})</td>
                    <td>
                      <strong>{{ item.availableToSell }}</strong>
                    </td>
                    <td>{{ item.reorderLevel }}</td>
                    <td>
                      @if (item.availableToSell <= 0) {
                        <span class="admin-badge admin-badge--danger">Out of Stock</span>
                      } @else {
                        <span class="admin-badge admin-badge--warning">Low Stock</span>
                      }
                    </td>
                    <td>
                      <a
                        *appHasPermission="['inventory:receive', 'inventory:manage']; mode: 'any'"
                        routerLink="/admin/inventory/receive"
                        [queryParams]="{
                          productId: item.productId,
                          variantSku: item.variantSku || '',
                          warehouseId: item.warehouseId,
                        }"
                        class="admin-btn admin-btn--sm admin-btn--primary"
                      >
                        Receive Stock
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </app-admin-layout>
  `,
})
export class AdminInventoryLowStockPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly items = signal<readonly InventoryItemRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly warehouseId = signal('');

  public ngOnInit(): void {
    this.inventoryService.listWarehouses('all').subscribe({
      next: (list) => this.warehouses.set(list),
    });
    this.loadLowStock();
  }

  protected loadLowStock(): void {
    this.loading.set(true);
    this.error.set(null);
    this.inventoryService
      .listLowStock({ search: this.search(), warehouseId: this.warehouseId(), limit: 50 })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading low-stock items.');
          this.loading.set(false);
        },
      });
  }
}
