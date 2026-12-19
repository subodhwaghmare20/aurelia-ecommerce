import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import { AdminInventoryService } from '../../../inventory/services/admin-inventory.service';
import type { AdminShipmentListResponse } from '../../models/admin-shipments.model';
import { AdminShipmentsService } from '../../services/admin-shipments.service';

@Component({
  selector: 'app-admin-shipment-list-page',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe, AdminLayoutComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Shipments"
      pageTitle="Shipment Management"
      pageSubtitle="Monitor outbound parcels, carrier dispatch references, tracking updates, and warehouse dispatches."
    >
      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search shipment #, order #, tracking #…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="page.set(1); loadShipments()"
          />
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); page.set(1); loadShipments()"
            aria-label="Filter by shipment status"
          >
            <option value="all">All Shipment Statuses</option>
            <option value="pending">pending</option>
            <option value="ready_to_ship">ready_to_ship</option>
            <option value="packed">packed</option>
            <option value="shipped">shipped</option>
            <option value="in_transit">in_transit</option>
            <option value="out_for_delivery">out_for_delivery</option>
            <option value="delivered">delivered</option>
            <option value="delivery_failed">delivery_failed</option>
            <option value="returned_to_sender">returned_to_sender</option>
            <option value="cancelled">cancelled</option>
          </select>
          <select
            class="admin-select"
            [ngModel]="warehouseId()"
            (ngModelChange)="warehouseId.set($event); page.set(1); loadShipments()"
            aria-label="Filter by warehouse"
          >
            <option value="">All Warehouses</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            (click)="page.set(1); loadShipments()"
          >
            Filter
          </button>
        </div>

        <div class="admin-row-actions">
          <button
            *appHasPermission="
              ['shipments.read', 'reports:export', 'shipments:manage'];
              mode: 'any'
            "
            type="button"
            class="admin-btn admin-btn--secondary"
            [disabled]="exporting()"
            (click)="downloadCsv()"
          >
            {{ exporting() ? 'Exporting…' : 'Export CSV' }}
          </button>
          <a
            *appHasPermission="['shipments.create', 'shipments:manage']; mode: 'any'"
            routerLink="/admin/shipments/create"
            class="admin-btn admin-btn--primary"
          >
            + Create Shipment
          </a>
        </div>
      </div>

      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading shipments…</p>
        } @else if (data(); as result) {
          @if (result.shipments.length === 0) {
            <p class="admin-muted">No shipments match your filters.</p>
          } @else {
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Shipment #</th>
                    <th>Order #</th>
                    <th>Customer</th>
                    <th>Carrier / Tracking</th>
                    <th>Status</th>
                    <th>Est. Delivery</th>
                    <th>Last Event</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of result.shipments; track s.id) {
                    <tr>
                      <td>
                        <a [routerLink]="['/admin/shipments', s.id]" class="admin-link-strong">
                          <code>{{ s.shipmentNumber }}</code>
                        </a>
                      </td>
                      <td>
                        <a [routerLink]="['/admin/orders', s.orderId]">
                          <code>{{ s.orderNumber }}</code>
                        </a>
                      </td>
                      <td>{{ s.customerName }}</td>
                      <td>
                        {{ s.carrierName }}
                        <div class="admin-muted admin-text-xs">
                          {{ s.trackingNumber || 'No tracking #' }}
                        </div>
                      </td>
                      <td>
                        <span
                          class="admin-badge"
                          [class.admin-badge--success]="s.status === 'delivered'"
                          [class.admin-badge--warning]="
                            s.status === 'delivery_failed' || s.status === 'pending'
                          "
                          [class.admin-badge--danger]="
                            s.status === 'cancelled' || s.status === 'returned_to_sender'
                          "
                        >
                          {{ s.status }}
                        </span>
                      </td>
                      <td class="admin-text-xs">
                        {{
                          s.estimatedDeliveryAt ? (s.estimatedDeliveryAt | date: 'mediumDate') : '—'
                        }}
                      </td>
                      <td class="admin-text-xs">
                        @if (s.trackingEvents.length > 0) {
                          {{ s.trackingEvents[s.trackingEvents.length - 1]!.description }}
                        } @else {
                          —
                        }
                      </td>
                      <td>
                        <a
                          [routerLink]="['/admin/shipments', s.id]"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                        >
                          Manage
                        </a>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <div class="admin-pagination">
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="result.pagination.currentPage <= 1"
                (click)="page.set(result.pagination.currentPage - 1); loadShipments()"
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
                (click)="page.set(result.pagination.currentPage + 1); loadShipments()"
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
export class AdminShipmentListPage implements OnInit {
  private readonly shipmentsService = inject(AdminShipmentsService);
  private readonly inventoryService = inject(AdminInventoryService);

  protected readonly data = signal<AdminShipmentListResponse | null>(null);
  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly search = signal('');
  protected readonly statusFilter = signal('all');
  protected readonly warehouseId = signal('');
  protected readonly page = signal(1);

  public ngOnInit(): void {
    this.inventoryService.listWarehouses('all').subscribe({
      next: (list) => this.warehouses.set(list),
    });
    this.loadShipments();
  }

  protected loadShipments(): void {
    this.loading.set(true);
    this.error.set(null);
    this.shipmentsService
      .listShipments({
        search: this.search(),
        status: this.statusFilter(),
        warehouseId: this.warehouseId(),
        page: this.page(),
        limit: 20,
      })
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading shipments.');
          this.loading.set(false);
        },
      });
  }

  protected downloadCsv(): void {
    this.exporting.set(true);
    this.shipmentsService
      .exportShipmentsCsv({
        search: this.search(),
        status: this.statusFilter(),
        warehouseId: this.warehouseId(),
      })
      .subscribe({
        next: (blob) => {
          this.exporting.set(false);
          if (typeof document === 'undefined') return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `admin-shipments-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          this.exporting.set(false);
          this.error.set(err?.error?.message ?? 'Failed exporting shipments.');
        },
      });
  }
}
