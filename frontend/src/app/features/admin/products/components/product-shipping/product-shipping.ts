import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-product-shipping',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="admin-panel"
      [formGroup]="form()"
      aria-label="Shipping, warranty, and return policies"
    >
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">6. Shipping, Dimensions, Warranty & Returns</h3>
          <p class="admin-panel__subtitle">
            Physical handling specs and policy bounds (shipping rates remain authoritative in
            checkout).
          </p>
        </div>
      </header>

      <div class="admin-form-grid">
        <div class="admin-form-field">
          <label for="ship-length">Length (cm)</label>
          <input id="ship-length" type="number" min="0" step="0.1" formControlName="lengthCm" />
        </div>
        <div class="admin-form-field">
          <label for="ship-width">Width (cm)</label>
          <input id="ship-width" type="number" min="0" step="0.1" formControlName="widthCm" />
        </div>
        <div class="admin-form-field">
          <label for="ship-height">Height (cm)</label>
          <input id="ship-height" type="number" min="0" step="0.1" formControlName="heightCm" />
        </div>
        <div class="admin-form-field">
          <label for="ship-weight">Product Weight (grams)</label>
          <input id="ship-weight" type="number" min="0" step="1" formControlName="weightGrams" />
        </div>

        <div class="admin-form-field">
          <label for="ship-class">Shipping Class</label>
          <select id="ship-class" formControlName="shippingClass">
            <option value="standard">Standard</option>
            <option value="express">Express</option>
            <option value="heavy">Heavy Freight</option>
            <option value="digital">Digital / No Physical Dispatch</option>
          </select>
        </div>
        <div class="admin-form-field">
          <label for="ship-dispatch">Estimated Dispatch (Days)</label>
          <input
            id="ship-dispatch"
            type="number"
            min="0"
            max="60"
            formControlName="estimatedDispatchDays"
          />
        </div>

        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="requiresShipping" />
            <span>Requires physical shipping</span>
          </label>
        </div>
        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="isFragile" />
            <span>Fragile handling required</span>
          </label>
        </div>
        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="freeShippingEligible" />
            <span>Eligible for promotional free shipping</span>
          </label>
        </div>

        <div class="admin-form-field">
          <label for="warranty-duration">Warranty Duration</label>
          <input
            id="warranty-duration"
            type="text"
            formControlName="warrantyDuration"
            placeholder="1 Year"
          />
        </div>
        <div class="admin-form-field">
          <label for="warranty-details">Warranty Coverage Summary</label>
          <input id="warranty-details" type="text" formControlName="warrantyDetails" />
        </div>

        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="returnEligible" />
            <span>Return eligible</span>
          </label>
        </div>
        <div class="admin-form-field">
          <label for="return-days">Return Window (Days, max 30)</label>
          <input
            id="return-days"
            type="number"
            min="0"
            max="30"
            formControlName="returnWindowDays"
          />
        </div>
        <div class="admin-form-field admin-form-field--checkbox">
          <label class="admin-toggle">
            <input type="checkbox" formControlName="replacementEligible" />
            <span>Replacement eligible</span>
          </label>
        </div>
        <div class="admin-form-field">
          <label for="replace-days">Replacement Window (Days, max 30)</label>
          <input
            id="replace-days"
            type="number"
            min="0"
            max="30"
            formControlName="replacementWindowDays"
          />
        </div>

        <div class="admin-form-field admin-form-field--full">
          <label for="return-desc">Return Policy Description</label>
          <textarea id="return-desc" rows="2" formControlName="returnPolicyDescription"></textarea>
        </div>
      </div>
    </section>
  `,
})
export class ProductShippingComponent {
  public readonly form = input.required<FormGroup>();
}
