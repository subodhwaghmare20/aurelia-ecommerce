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
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminProductListItem } from '../../../products/models/admin-product.model';
import { AdminProductService } from '../../../products/services/admin-product.service';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type { AdminWarehouse, InventoryItemRecord } from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-receive-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, InventorySubnavComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Receive Stock"
      pageSubtitle="Record inbound inventory receipts against active warehouses with immutable ledger tracking."
    >
      <app-inventory-subnav />

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        <h3>Inbound Stock Receipt</h3>
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>Filter Product Catalog</span>
            <input
              type="search"
              class="admin-input"
              placeholder="Search products by name or SKU…"
              [ngModel]="productSearch()"
              (ngModelChange)="productSearch.set($event)"
              (keyup.enter)="loadProducts()"
            />
          </label>
          <div class="admin-field admin-field--end">
            <button type="button" class="admin-btn admin-btn--secondary" (click)="loadProducts()">
              Find Products
            </button>
          </div>
          <label class="admin-field">
            <span>Product *</span>
            <select
              class="admin-select"
              [ngModel]="selectedProductId()"
              (ngModelChange)="selectedProductId.set($event); selectedVariantSku.set('')"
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
              placeholder="Leave blank for non-variant product"
              [ngModel]="selectedVariantSku()"
              (ngModelChange)="selectedVariantSku.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Destination Warehouse *</span>
            <select
              class="admin-select"
              [ngModel]="warehouseId()"
              (ngModelChange)="warehouseId.set($event)"
            >
              <option value="">-- Select Active Warehouse --</option>
              @for (w of warehouses(); track w.id) {
                <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Quantity Received *</span>
            <input
              type="number"
              min="1"
              class="admin-input"
              [ngModel]="quantity()"
              (ngModelChange)="quantity.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Purchase / Shipment Reference</span>
            <input
              type="text"
              class="admin-input"
              placeholder="e.g. GRN-2026-104"
              [ngModel]="purchaseReference()"
              (ngModelChange)="purchaseReference.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Supplier Reference Note</span>
            <input
              type="text"
              class="admin-input"
              placeholder="Optional vendor reference"
              [ngModel]="supplierReference()"
              (ngModelChange)="supplierReference.set($event)"
            />
          </label>
          <label *appHasPermission="'inventory:view_cost'" class="admin-field">
            <span>Unit Cost (INR, optional)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              class="admin-input"
              [ngModel]="unitCost()"
              (ngModelChange)="unitCost.set($event)"
            />
          </label>
          <label class="admin-field">
            <span>Reason / Notes</span>
            <input
              type="text"
              class="admin-input"
              [ngModel]="reason()"
              (ngModelChange)="reason.set($event)"
            />
          </label>
        </div>

        <div class="admin-modal__actions">
          <button
            type="button"
            class="admin-btn admin-btn--primary"
            [disabled]="submitting() || !canSubmit()"
            (click)="submitReceipt()"
          >
            {{ submitting() ? 'Recording Receipt…' : 'Confirm Stock Receipt' }}
          </button>
        </div>
      </section>

      @if (lastUpdatedItem(); as item) {
        <section class="admin-panel">
          <h3>Latest Updated Balance</h3>
          <p>
            <strong>{{ item.productName }}</strong> (<code>{{ item.sku }}</code
            >) at <strong>{{ item.warehouseName }}</strong>: Physical
            <strong>{{ item.physicalStock }}</strong> · Reserved
            <strong>{{ item.reservedStock }}</strong> · Available to Sell
            <strong>{{ item.availableToSell }}</strong>
          </p>
        </section>
      }
    </app-admin-layout>
  `,
})
export class AdminInventoryReceivePage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly productService = inject(AdminProductService);
  private readonly route = inject(ActivatedRoute);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly products = signal<readonly AdminProductListItem[]>([]);
  protected readonly productSearch = signal('');

  protected readonly selectedProductId = signal('');
  protected readonly selectedVariantSku = signal('');
  protected readonly warehouseId = signal('');
  protected readonly quantity = signal(10);
  protected readonly purchaseReference = signal('');
  protected readonly supplierReference = signal('');
  protected readonly unitCost = signal<number | null>(null);
  protected readonly reason = signal('Inbound warehouse stock receipt');

  protected readonly submitting = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly lastUpdatedItem = signal<InventoryItemRecord | null>(null);

  protected readonly canSubmit = computed(
    () =>
      Boolean(this.selectedProductId()) &&
      Boolean(this.warehouseId()) &&
      Number.isInteger(Number(this.quantity())) &&
      Number(this.quantity()) > 0,
  );

  public ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('productId')) this.selectedProductId.set(qp.get('productId')!);
    if (qp.get('variantSku')) this.selectedVariantSku.set(qp.get('variantSku')!);
    if (qp.get('warehouseId')) this.warehouseId.set(qp.get('warehouseId')!);

    this.inventoryService.listWarehouses('active').subscribe({
      next: (list) => {
        this.warehouses.set(list);
        if (!this.warehouseId() && list.length > 0) {
          const primary = list.find((w) => w.isPrimary) ?? list[0];
          if (primary) this.warehouseId.set(primary.id);
        }
      },
    });
    this.loadProducts();
  }

  protected loadProducts(): void {
    this.productService
      .listProducts({ page: 1, limit: 50, search: this.productSearch() })
      .subscribe({
        next: (res) => this.products.set(res.products),
      });
  }

  protected submitReceipt(): void {
    this.submitting.set(true);
    this.error.set(null);
    this.feedback.set(null);
    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ?? `rcv-${Date.now()}-${Math.random()}`;

    this.inventoryService
      .receiveStock({
        productId: this.selectedProductId(),
        variantSku: this.selectedVariantSku().trim() || null,
        warehouseId: this.warehouseId(),
        quantity: Number(this.quantity()),
        purchaseReference: this.purchaseReference().trim(),
        supplierReference: this.supplierReference().trim(),
        reason: this.reason().trim() || 'Inbound stock received',
        ...(this.unitCost() !== null && String(this.unitCost()) !== ''
          ? { unitCost: Number(this.unitCost()) }
          : {}),
        idempotencyKey,
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.lastUpdatedItem.set(res.item);
          this.feedback.set(
            `Received ${this.quantity()} unit(s) of ${res.item.sku} into ${res.item.warehouseName}.`,
          );
        },
        error: (err) => {
          this.submitting.set(false);
          this.error.set(err?.error?.message ?? 'Failed to receive stock.');
        },
      });
  }
}
