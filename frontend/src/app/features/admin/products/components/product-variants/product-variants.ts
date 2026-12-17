import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormArray, FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-product-variants',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Product variants">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">5. Product Variants</h3>
          <p class="admin-panel__subtitle">
            Compatible with cart and order snapshots. Every variant requires a unique SKU and
            attributes.
          </p>
        </div>
        <button type="button" class="admin-btn admin-btn--secondary" (click)="addVariant.emit()">
          + Add Variant
        </button>
      </header>

      @if (variantsArray().hasError('duplicateVariantSku')) {
        <p class="admin-alert admin-alert--error" role="alert">
          Duplicate variant SKU detected: {{ variantsArray().getError('duplicateVariantSku') }}.
          Every variant SKU must be unique.
        </p>
      }

      @if (variantsArray().controls.length === 0) {
        <p class="admin-cell-sub">Single-SKU product (no variants configured).</p>
      } @else {
        <div class="admin-variant-list">
          @for (ctrl of variantGroups(); track $index; let idx = $index) {
            <article class="admin-variant-card" [formGroup]="ctrl">
              <div class="admin-variant-card__head">
                <strong>Variant #{{ idx + 1 }}</strong>
                <button
                  type="button"
                  class="admin-btn admin-btn--danger-ghost"
                  (click)="removeVariant.emit(idx)"
                >
                  Remove Variant
                </button>
              </div>

              <div class="admin-form-grid">
                <div class="admin-form-field">
                  <label [attr.for]="'v-name-' + idx">Variant Name</label>
                  <input
                    [id]="'v-name-' + idx"
                    type="text"
                    formControlName="variantName"
                    placeholder="Midnight Black / 256GB"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-sku-' + idx">Variant SKU *</label>
                  <input
                    [id]="'v-sku-' + idx"
                    type="text"
                    formControlName="variantSku"
                    placeholder="SKU-BLK-256"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-attrs-' + idx"
                    >Attributes (key:value pairs, comma-separated) *</label
                  >
                  <input
                    [id]="'v-attrs-' + idx"
                    type="text"
                    formControlName="attributesText"
                    placeholder="color:Black, storage:256GB"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-price-' + idx">Price Override</label>
                  <input
                    [id]="'v-price-' + idx"
                    type="number"
                    min="1"
                    step="0.01"
                    formControlName="priceOverride"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-mrp-' + idx">MRP Override</label>
                  <input
                    [id]="'v-mrp-' + idx"
                    type="number"
                    min="1"
                    step="0.01"
                    formControlName="mrpOverride"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-stock-' + idx">Stock Reference / Quantity</label>
                  <input
                    [id]="'v-stock-' + idx"
                    type="number"
                    min="0"
                    step="1"
                    formControlName="stockQuantity"
                  />
                </div>
                <div class="admin-form-field">
                  <label [attr.for]="'v-avail-' + idx">Availability</label>
                  <select [id]="'v-avail-' + idx" formControlName="availability">
                    <option value="in_stock">In stock</option>
                    <option value="limited_stock">Limited stock</option>
                    <option value="out_of_stock">Out of stock</option>
                  </select>
                </div>
                <div class="admin-form-field admin-form-field--checkbox">
                  <label class="admin-toggle">
                    <input type="checkbox" formControlName="isActive" />
                    <span>Variant Active</span>
                  </label>
                </div>
              </div>
            </article>
          }
        </div>
      }
    </section>
  `,
})
export class ProductVariantsComponent {
  public readonly variantsArray = input.required<FormArray<FormGroup>>();
  public readonly addVariant = output<void>();
  public readonly removeVariant = output<number>();

  protected variantGroups(): FormGroup[] {
    return this.variantsArray().controls;
  }
}
