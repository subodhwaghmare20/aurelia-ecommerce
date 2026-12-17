import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';

@Component({
  selector: 'app-product-pricing',
  standalone: true,
  imports: [CurrencyPipe, ReactiveFormsModule, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="admin-panel"
      [formGroup]="pricingGroup()"
      aria-label="Product pricing and taxes"
    >
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">2. Pricing, Discounts & Tax</h3>
          <p class="admin-panel__subtitle">
            All final discounts and rules are recalculated authoritatively by the backend in integer
            paise.
          </p>
        </div>
        <span class="admin-panel__pill">Est. Discount: {{ discountPreviewPercent() }}%</span>
      </header>

      <div class="admin-form-grid">
        <div class="admin-form-field">
          <label for="price-mrp">MRP / Original Price *</label>
          <input id="price-mrp" type="number" min="1" step="0.01" formControlName="originalPrice" />
        </div>

        <div class="admin-form-field">
          <label for="price-selling">Selling Price *</label>
          <input
            id="price-selling"
            type="number"
            min="1"
            step="0.01"
            formControlName="sellingPrice"
          />
          @if (pricingGroup().hasError('sellingExceedsMrp')) {
            <span class="admin-field-error">Selling price cannot exceed MRP.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="price-disc-type">Discount Type</label>
          <select id="price-disc-type" formControlName="discountType">
            <option value="none">None / Derived from MRP & Selling</option>
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Amount</option>
          </select>
        </div>

        <div class="admin-form-field">
          <label for="price-disc-val">Discount Value</label>
          <input
            id="price-disc-val"
            type="number"
            min="0"
            step="0.01"
            formControlName="discountValue"
          />
        </div>

        <div class="admin-form-field">
          <label for="price-tax">GST / Tax Rate (%)</label>
          <input
            id="price-tax"
            type="number"
            min="0"
            max="50"
            step="0.1"
            formControlName="taxPercentage"
          />
        </div>

        <div class="admin-form-field">
          <label for="price-currency">Currency</label>
          <select id="price-currency" formControlName="currency">
            <option value="INR">INR (₹)</option>
          </select>
        </div>

        <div
          class="admin-form-field"
          *appHasPermission="
            ['products:cost_price:read', 'products:manage', 'products:update'];
            mode: 'any'
          "
        >
          <label for="price-cost">Cost Price (Internal Only)</label>
          <input id="price-cost" type="number" min="0" step="0.01" formControlName="costPrice" />
          <span class="admin-cell-sub"
            >Hidden from public storefront APIs and restricted roles.</span
          >
        </div>

        <div
          class="admin-form-field"
          *appHasPermission="
            ['products:cost_price:read', 'products:manage', 'products:update'];
            mode: 'any'
          "
        >
          <label for="price-min">Minimum Selling Price Floor</label>
          <input
            id="price-min"
            type="number"
            min="0"
            step="0.01"
            formControlName="minimumSellingPrice"
          />
        </div>

        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="taxInclusive" />
            <span>Price is inclusive of GST/tax</span>
          </label>
        </div>
      </div>

      <p class="admin-accounting-note">
        Customer preview: {{ sellingValue() | currency: 'INR' : 'symbol' : '1.0-2' }} vs MRP
        {{ mrpValue() | currency: 'INR' : 'symbol' : '1.0-2' }}
      </p>
    </section>
  `,
})
export class ProductPricingComponent {
  public readonly pricingGroup = input.required<FormGroup>();

  protected readonly mrpValue = computed(
    () => Number(this.pricingGroup().get('originalPrice')?.value ?? 0) || 0,
  );
  protected readonly sellingValue = computed(
    () => Number(this.pricingGroup().get('sellingPrice')?.value ?? 0) || 0,
  );

  protected readonly discountPreviewPercent = computed(() => {
    const mrp = Math.round(this.mrpValue() * 100);
    const selling = Math.round(this.sellingValue() * 100);
    if (mrp <= 0 || selling >= mrp) {
      return 0;
    }
    return Math.round(((mrp - selling) / mrp) * 100);
  });
}
