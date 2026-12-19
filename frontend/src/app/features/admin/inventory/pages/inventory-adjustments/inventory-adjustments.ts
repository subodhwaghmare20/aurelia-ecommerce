import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminProductListItem } from '../../../products/models/admin-product.model';
import { AdminProductService } from '../../../products/services/admin-product.service';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type {
  AdminWarehouse,
  InventoryItemRecord,
  StockAdjustmentType,
} from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-adjustments-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, InventorySubnavComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Stock Adjustments"
      pageSubtitle="Perform audited cycle counts, shrinkage write-offs, damaged goods deductions, and returns restocking."
    >
      <app-inventory-subnav />

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        <h3>Record Inventory Adjustment</h3>
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>Product *</span>
            <select
              class="admin-select"
              [ngModel]="productId()"
              (ngModelChange)="productId.set($event)"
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
              placeholder="Leave blank if non-variant"
              [ngModel]="variantSku()"
              (ngModelChange)="variantSku.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Warehouse *</span>
            <select
              class="admin-select"
              [ngModel]="warehouseId()"
              (ngModelChange)="warehouseId.set($event)"
            >
              <option value="">-- Select Warehouse --</option>
              @for (w of warehouses(); track w.id) {
                <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Adjustment Type *</span>
            <select
              class="admin-select"
              [ngModel]="adjustmentType()"
              (ngModelChange)="adjustmentType.set($event)"
            >
              <option value="increase">Manual Increase (+)</option>
              <option value="decrease">Manual Decrease (-)</option>
              <option value="set_count">Set Exact Physical Count (=)</option>
              <option value="damaged">Damaged Goods (-)</option>
              <option value="expired">Expired Goods (-)</option>
              <option value="lost">Lost / Shrinkage (-)</option>
              <option value="found">Found During Audit (+)</option>
              <option value="returned">Customer Return Restocked (+)</option>
              <option value="opening_stock">Opening Stock (+)</option>
            </select>
          </label>
          <label class="admin-field">
            <span>Quantity / Target Count *</span>
            <input
              type="number"
              min="0"
              class="admin-input"
              [ngModel]="quantity()"
              (ngModelChange)="quantity.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Reference ID (optional)</span>
            <input
              type="text"
              class="admin-input"
              placeholder="Cycle count # or RMA ref"
              [ngModel]="referenceId()"
              (ngModelChange)="referenceId.set($event)"
            />
          </label>
        </div>

        <label class="admin-field">
          <span>Mandatory Audit Reason *</span>
          <textarea
            rows="2"
            class="admin-input"
            placeholder="Explain why stock is being adjusted (minimum 3 characters)…"
            [ngModel]="reason()"
            (ngModelChange)="reason.set($event)"
          ></textarea>
        </label>

        <div class="admin-modal__actions">
          <button
            type="button"
            class="admin-btn admin-btn--primary"
            [disabled]="submitting() || !canSubmit()"
            (click)="submitAdjustment()"
          >
            {{ submitting() ? 'Applying…' : 'Apply Stock Adjustment' }}
          </button>
        </div>
      </section>

      @if (updatedItem(); as item) {
        <section class="admin-panel">
          <h3>Resulting Warehouse Balance</h3>
          <p>
            <strong>{{ item.sku }}</strong> at <strong>{{ item.warehouseName }}</strong>: Physical
            <strong>{{ item.physicalStock }}</strong> · Reserved
            <strong>{{ item.reservedStock }}</strong> · Available
            <strong>{{ item.availableToSell }}</strong>
          </p>
        </section>
      }
    </app-admin-layout>
  `,
})
export class AdminInventoryAdjustmentsPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly productService = inject(AdminProductService);
  private readonly route = inject(ActivatedRoute);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly products = signal<readonly AdminProductListItem[]>([]);
  protected readonly productId = signal('');
  protected readonly variantSku = signal('');
  protected readonly warehouseId = signal('');
  protected readonly adjustmentType = signal<StockAdjustmentType>('increase');
  protected readonly quantity = signal(1);
  protected readonly referenceId = signal('');
  protected readonly reason = signal('');

  protected readonly submitting = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly updatedItem = signal<InventoryItemRecord | null>(null);

  protected readonly canSubmit = computed(() => {
    const qty = Number(this.quantity());
    const min = this.adjustmentType() === 'set_count' ? 0 : 1;
    return (
      Boolean(this.productId()) &&
      Boolean(this.warehouseId()) &&
      Number.isInteger(qty) &&
      qty >= min &&
      this.reason().trim().length >= 3
    );
  });

  public ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('productId')) this.productId.set(qp.get('productId')!);
    if (qp.get('variantSku')) this.variantSku.set(qp.get('variantSku')!);
    if (qp.get('warehouseId')) this.warehouseId.set(qp.get('warehouseId')!);

    this.inventoryService.listWarehouses('all').subscribe({
      next: (list) => {
        this.warehouses.set(list);
        if (!this.warehouseId() && list.length > 0) {
          this.warehouseId.set(list[0]!.id);
        }
      },
    });
    this.productService.listProducts({ page: 1, limit: 50 }).subscribe({
      next: (res) => this.products.set(res.products),
    });
  }

  protected submitAdjustment(): void {
    this.submitting.set(true);
    this.error.set(null);
    this.feedback.set(null);
    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ?? `adj-${Date.now()}-${Math.random()}`;

    this.inventoryService
      .adjustStock({
        productId: this.productId(),
        variantSku: this.variantSku().trim() || null,
        warehouseId: this.warehouseId(),
        adjustmentType: this.adjustmentType(),
        quantity: Number(this.quantity()),
        reason: this.reason().trim(),
        referenceId: this.referenceId().trim() || null,
        idempotencyKey,
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.updatedItem.set(res.item);
          this.feedback.set(
            `Adjustment recorded for ${res.item.sku}. New physical balance: ${res.item.physicalStock}.`,
          );
          this.reason.set('');
        },
        error: (err) => {
          this.submitting.set(false);
          this.error.set(err?.error?.message ?? 'Failed to apply stock adjustment.');
        },
      });
  }
}
