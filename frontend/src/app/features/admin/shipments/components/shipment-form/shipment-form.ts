import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnChanges,
  output,
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import type { OrderShippableItemAllocation } from '../../../orders/models/admin-orders.model';
import type { CarrierProviderSummary } from '../../models/admin-shipments.model';

@Component({
  selector: 'app-admin-shipment-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form
      [formGroup]="form"
      (ngSubmit)="submit()"
      class="admin-panel"
      aria-label="Create shipment form"
    >
      <h3>Shipment Details &amp; Packages</h3>

      <div class="admin-form-grid">
        <label class="admin-field">
          <span>Fulfillment Warehouse *</span>
          <select class="admin-select" formControlName="warehouseId">
            <option value="">-- Select Active Warehouse --</option>
            @for (w of warehouses(); track w.id) {
              <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
            }
          </select>
        </label>

        <label class="admin-field">
          <span>Carrier Provider</span>
          <select class="admin-select" formControlName="carrierCode">
            @for (c of carriers(); track c.code) {
              <option [value]="c.code">
                {{ c.displayName }} {{ c.isLiveProvider ? '(Webhook Configured)' : '(Manual)' }}
              </option>
            }
          </select>
        </label>

        <label class="admin-field">
          <span>Carrier Name *</span>
          <input
            type="text"
            class="admin-input"
            formControlName="carrierName"
            placeholder="e.g. Delhivery / BlueDart"
          />
        </label>

        <label class="admin-field">
          <span>Carrier Service *</span>
          <input
            type="text"
            class="admin-input"
            formControlName="carrierService"
            placeholder="Standard Surface / Express"
          />
        </label>

        <label class="admin-field">
          <span>Tracking Number (optional)</span>
          <input type="text" class="admin-input" formControlName="trackingNumber" />
        </label>

        <label class="admin-field">
          <span>Tracking URL (optional HTTP/HTTPS)</span>
          <input
            type="url"
            class="admin-input"
            formControlName="trackingUrl"
            placeholder="https://…"
          />
        </label>

        <label class="admin-field">
          <span>Initial Status</span>
          <select class="admin-select" formControlName="initialStatus">
            <option value="pending">pending</option>
            <option value="ready_to_ship">ready_to_ship</option>
            <option value="packed">packed</option>
            <option value="shipped">shipped</option>
          </select>
        </label>

        <label class="admin-field">
          <span>Package Count *</span>
          <input type="number" min="1" class="admin-input" formControlName="packageCount" />
        </label>

        <label class="admin-field">
          <span>Weight (grams, optional)</span>
          <input type="number" min="1" class="admin-input" formControlName="packageWeightGrams" />
        </label>

        <label class="admin-field">
          <span>Operational Shipping Cost (INR, optional)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            class="admin-input"
            formControlName="shippingCostRupees"
            placeholder="Defaults to order shipping charge"
          />
        </label>

        <label class="admin-field">
          <span>Shipping Reference</span>
          <input
            type="text"
            class="admin-input"
            formControlName="shippingReference"
            placeholder="Manifest / pickup ref"
          />
        </label>

        <label class="admin-field">
          <span>Estimated Delivery Date</span>
          <input type="date" class="admin-input" formControlName="estimatedDeliveryAt" />
        </label>
      </div>

      <label class="admin-field">
        <span>Internal Shipment Notes</span>
        <textarea
          rows="2"
          class="admin-input"
          formControlName="notes"
          placeholder="Handling notes (internal staff only)…"
        ></textarea>
      </label>

      <h4>Items to Include</h4>
      <div formArrayName="items" class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Remaining</th>
              <th>Ship Quantity</th>
            </tr>
          </thead>
          <tbody>
            @for (ctrl of itemControls; track ctrl.value.orderItemId; let i = $index) {
              <tr [formGroupName]="i">
                <td>{{ ctrl.value.productName }}</td>
                <td>
                  <code>{{ ctrl.value.sku }}</code>
                </td>
                <td>{{ ctrl.value.maxQuantity }}</td>
                <td>
                  <input
                    type="number"
                    min="0"
                    [max]="ctrl.value.maxQuantity"
                    class="admin-input"
                    style="max-width: 110px"
                    formControlName="quantity"
                  />
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      <div class="admin-modal__actions" style="margin-top: 1rem">
        <button
          type="submit"
          class="admin-btn admin-btn--primary"
          [disabled]="submitting() || form.invalid || !hasPositiveItemQty()"
        >
          {{ submitting() ? 'Creating Shipment…' : 'Create Shipment' }}
        </button>
      </div>
    </form>
  `,
})
export class AdminShipmentFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  public readonly orderId = input.required<string>();
  public readonly shippableItems = input.required<readonly OrderShippableItemAllocation[]>();
  public readonly warehouses = input.required<readonly AdminWarehouse[]>();
  public readonly carriers = input.required<readonly CarrierProviderSummary[]>();
  public readonly defaultWarehouseId = input<string | null>(null);
  public readonly submitting = input<boolean>(false);

  public readonly submitted = output<{
    readonly warehouseId: string;
    readonly carrierCode: string;
    readonly carrierName: string;
    readonly carrierService: string;
    readonly trackingNumber: string | null;
    readonly trackingUrl: string | null;
    readonly items: readonly { readonly orderItemId: string; readonly quantity: number }[];
    readonly packageCount: number;
    readonly packageWeightGrams: number | null;
    readonly shippingCostPaise: number | null;
    readonly shippingReference: string;
    readonly notes: string;
    readonly estimatedDeliveryAt: string | null;
    readonly initialStatus: 'pending' | 'ready_to_ship' | 'packed' | 'shipped';
  }>();

  protected readonly form = this.fb.nonNullable.group({
    warehouseId: ['', Validators.required],
    carrierCode: ['manual'],
    carrierName: ['Aurelia Manual Dispatch', [Validators.required, Validators.minLength(2)]],
    carrierService: ['Standard Surface', Validators.required],
    trackingNumber: [''],
    trackingUrl: [''],
    initialStatus: ['pending' as 'pending' | 'ready_to_ship' | 'packed' | 'shipped'],
    packageCount: [1, [Validators.required, Validators.min(1)]],
    packageWeightGrams: [''],
    shippingCostRupees: [''],
    shippingReference: [''],
    estimatedDeliveryAt: [''],
    notes: [''],
    items: this.fb.array<FormGroup>([]),
  });

  protected get itemControls(): readonly FormGroup[] {
    return this.itemsArray.controls;
  }

  private get itemsArray(): FormArray<FormGroup> {
    return this.form.controls.items;
  }

  public ngOnChanges(): void {
    const whId = this.defaultWarehouseId() || this.warehouses()[0]?.id || '';
    if (whId && !this.form.controls.warehouseId.value) {
      this.form.controls.warehouseId.setValue(whId);
    }

    const array = this.itemsArray;
    array.clear();
    for (const item of this.shippableItems()) {
      if (item.remainingQuantity <= 0) continue;
      array.push(
        this.fb.nonNullable.group({
          orderItemId: [item.orderItemId],
          productName: [item.productName],
          sku: [item.sku],
          maxQuantity: [item.remainingQuantity],
          quantity: [
            item.remainingQuantity,
            [Validators.min(0), Validators.max(item.remainingQuantity)],
          ],
        }),
      );
    }
  }

  protected hasPositiveItemQty(): boolean {
    return this.itemControls.some((c) => Number(c.value['quantity']) > 0);
  }

  protected submit(): void {
    if (this.form.invalid || !this.hasPositiveItemQty()) return;
    const raw = this.form.getRawValue();
    const items = this.itemControls
      .map((c) => ({
        orderItemId: String(c.value['orderItemId']),
        quantity: Number(c.value['quantity']),
      }))
      .filter((i) => i.quantity > 0);

    const weightRaw = Number(raw.packageWeightGrams);
    const costRaw = raw.shippingCostRupees.trim() ? Number(raw.shippingCostRupees) : null;

    this.submitted.emit({
      warehouseId: raw.warehouseId,
      carrierCode: raw.carrierCode,
      carrierName: raw.carrierName.trim(),
      carrierService: raw.carrierService.trim(),
      trackingNumber: raw.trackingNumber.trim() || null,
      trackingUrl: raw.trackingUrl.trim() || null,
      items,
      packageCount: Number(raw.packageCount) || 1,
      packageWeightGrams:
        Number.isFinite(weightRaw) && weightRaw > 0 ? Math.round(weightRaw) : null,
      shippingCostPaise:
        costRaw !== null && Number.isFinite(costRaw) && costRaw >= 0
          ? Math.round(costRaw * 100)
          : null,
      shippingReference: raw.shippingReference.trim(),
      notes: raw.notes.trim(),
      estimatedDeliveryAt: raw.estimatedDeliveryAt.trim() || null,
      initialStatus: raw.initialStatus,
    });
  }
}
