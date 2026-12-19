import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminProductListItem } from '../../../products/models/admin-product.model';
import { AdminProductService } from '../../../products/services/admin-product.service';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type {
  AdminWarehouse,
  StockTransferRecord,
  StockTransferStatus,
} from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-transfers-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, InventorySubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Stock Transfers"
      pageSubtitle="Move inventory safely across active warehouses with source reservations and double-spend protection."
    >
      <app-inventory-subnav />

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        <h3>New Warehouse Transfer</h3>
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>Source Warehouse *</span>
            <select
              class="admin-select"
              [ngModel]="sourceWarehouseId()"
              (ngModelChange)="sourceWarehouseId.set($event)"
            >
              <option value="">-- Source Warehouse --</option>
              @for (w of warehouses(); track w.id) {
                <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Destination Warehouse *</span>
            <select
              class="admin-select"
              [ngModel]="destinationWarehouseId()"
              (ngModelChange)="destinationWarehouseId.set($event)"
            >
              <option value="">-- Destination Warehouse --</option>
              @for (w of warehouses(); track w.id) {
                <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Product *</span>
            <select
              class="admin-select"
              [ngModel]="lineProductId()"
              (ngModelChange)="lineProductId.set($event)"
            >
              <option value="">-- Select Product --</option>
              @for (p of products(); track p.id) {
                <option [value]="p.id">{{ p.name }} ({{ p.sku }})</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Variant SKU (optional)</span>
            <input
              type="text"
              class="admin-input"
              [ngModel]="lineVariantSku()"
              (ngModelChange)="lineVariantSku.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Quantity *</span>
            <input
              type="number"
              min="1"
              class="admin-input"
              [ngModel]="lineQuantity()"
              (ngModelChange)="lineQuantity.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Initial State</span>
            <select
              class="admin-select"
              [ngModel]="initialStatus()"
              (ngModelChange)="initialStatus.set($event)"
            >
              <option value="initiated">Initiate Immediately (Reserve Stock)</option>
              <option value="draft">Save as Draft</option>
            </select>
          </label>
        </div>
        <label class="admin-field">
          <span>Transfer Notes</span>
          <input
            type="text"
            class="admin-input"
            placeholder="Rebalancing regional stock…"
            [ngModel]="notes()"
            (ngModelChange)="notes.set($event)"
          />
        </label>
        <div class="admin-modal__actions">
          <button
            type="button"
            class="admin-btn admin-btn--primary"
            [disabled]="
              saving() ||
              !sourceWarehouseId() ||
              !destinationWarehouseId() ||
              sourceWarehouseId() === destinationWarehouseId() ||
              !lineProductId()
            "
            (click)="createTransfer()"
          >
            {{ saving() ? 'Creating…' : 'Create Transfer' }}
          </button>
        </div>
      </section>

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadTransfers()"
            aria-label="Filter transfers by status"
          >
            <option value="all">All Transfer Statuses</option>
            <option value="draft">Draft</option>
            <option value="initiated">Initiated</option>
            <option value="in_transit">In Transit</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading stock transfers…</p>
        } @else if (transfers().length === 0) {
          <p class="admin-muted">No stock transfers found.</p>
        } @else {
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Transfer #</th>
                  <th>Route</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (t of transfers(); track t.id) {
                  <tr>
                    <td>
                      <code>{{ t.transferNumber }}</code>
                    </td>
                    <td>{{ t.sourceWarehouseCode }} → {{ t.destinationWarehouseCode }}</td>
                    <td>
                      @for (line of t.items; track line.sku) {
                        <div>
                          {{ line.quantity }} × <code>{{ line.sku }}</code>
                        </div>
                      }
                    </td>
                    <td>
                      <span class="admin-badge">{{ t.status }}</span>
                    </td>
                    <td>{{ t.cancellationReason || t.notes || '—' }}</td>
                    <td>
                      <div class="admin-row-actions">
                        @if (t.status === 'draft') {
                          <button
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            [disabled]="saving()"
                            (click)="runAction(t.id, 'initiate')"
                          >
                            Initiate
                          </button>
                        }
                        @if (t.status === 'initiated') {
                          <button
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            [disabled]="saving()"
                            (click)="runAction(t.id, 'dispatch')"
                          >
                            Dispatch
                          </button>
                        }
                        @if (t.status === 'initiated' || t.status === 'in_transit') {
                          <button
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--primary"
                            [disabled]="saving()"
                            (click)="runAction(t.id, 'complete')"
                          >
                            Complete
                          </button>
                        }
                        @if (
                          t.status === 'draft' ||
                          t.status === 'initiated' ||
                          t.status === 'in_transit'
                        ) {
                          <button
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--danger-ghost"
                            [disabled]="saving()"
                            (click)="runAction(t.id, 'cancel')"
                          >
                            Cancel
                          </button>
                        }
                      </div>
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
export class AdminInventoryTransfersPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly productService = inject(AdminProductService);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly products = signal<readonly AdminProductListItem[]>([]);
  protected readonly transfers = signal<readonly StockTransferRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);

  protected readonly sourceWarehouseId = signal('');
  protected readonly destinationWarehouseId = signal('');
  protected readonly lineProductId = signal('');
  protected readonly lineVariantSku = signal('');
  protected readonly lineQuantity = signal(5);
  protected readonly initialStatus = signal<'draft' | 'initiated'>('initiated');
  protected readonly notes = signal('');
  protected readonly statusFilter = signal<'all' | StockTransferStatus>('all');

  public ngOnInit(): void {
    this.inventoryService.listWarehouses('active').subscribe({
      next: (list) => {
        this.warehouses.set(list);
        if (list.length >= 2) {
          this.sourceWarehouseId.set(list[0]!.id);
          this.destinationWarehouseId.set(list[1]!.id);
        }
      },
    });
    this.productService.listProducts({ page: 1, limit: 50 }).subscribe({
      next: (res) => this.products.set(res.products),
    });
    this.loadTransfers();
  }

  protected loadTransfers(): void {
    this.loading.set(true);
    this.inventoryService.listTransfers({ status: this.statusFilter(), limit: 25 }).subscribe({
      next: (res) => {
        this.transfers.set(res.transfers);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Failed loading transfers.');
        this.loading.set(false);
      },
    });
  }

  protected createTransfer(): void {
    this.saving.set(true);
    this.error.set(null);
    this.feedback.set(null);
    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ?? `trf-${Date.now()}-${Math.random()}`;

    this.inventoryService
      .createTransfer({
        sourceWarehouseId: this.sourceWarehouseId(),
        destinationWarehouseId: this.destinationWarehouseId(),
        items: [
          {
            productId: this.lineProductId(),
            variantSku: this.lineVariantSku().trim() || null,
            quantity: Number(this.lineQuantity()) || 1,
          },
        ],
        notes: this.notes().trim(),
        status: this.initialStatus(),
        idempotencyKey,
      })
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.feedback.set(`Created transfer ${created.transferNumber} (${created.status}).`);
          this.notes.set('');
          this.loadTransfers();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'Failed creating stock transfer.');
        },
      });
  }

  protected runAction(
    transferId: string,
    action: 'initiate' | 'dispatch' | 'complete' | 'cancel',
  ): void {
    this.saving.set(true);
    this.error.set(null);
    this.feedback.set(null);
    const reason = action === 'cancel' ? 'Cancelled by administrator' : '';
    this.inventoryService.transitionTransfer(transferId, action, reason).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.feedback.set(`Transfer ${updated.transferNumber} transitioned to ${updated.status}.`);
        this.loadTransfers();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? `Failed executing transfer action "${action}".`);
      },
    });
  }
}
