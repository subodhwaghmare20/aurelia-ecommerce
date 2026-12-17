import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-product-status',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" [formGroup]="form()" aria-label="Visibility and merchandising">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">8. Visibility, Stock Snapshot & Merchandising</h3>
          <p class="admin-panel__subtitle">
            Control storefront publication state, homepage merchandising, and baseline stock
            reference.
          </p>
        </div>
      </header>

      <div class="admin-form-grid">
        <div class="admin-form-field">
          <label for="vis-status">Lifecycle Status *</label>
          <select id="vis-status" formControlName="status">
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <div class="admin-form-field">
          <label for="vis-pub">Storefront Publication *</label>
          <select id="vis-pub" formControlName="publicationStatus">
            <option value="unpublished">Unpublished (Hidden)</option>
            <option value="published">Published (Visible)</option>
            <option value="scheduled">Scheduled</option>
          </select>
        </div>
        <div class="admin-form-field">
          <label for="vis-stock">Initial / Baseline Stock Count</label>
          <input id="vis-stock" type="number" min="0" step="1" formControlName="stockCount" />
        </div>
        <div class="admin-form-field">
          <label for="vis-avail">Stock Availability</label>
          <select id="vis-avail" formControlName="availability">
            <option value="in_stock">In stock</option>
            <option value="limited_stock">Limited stock</option>
            <option value="out_of_stock">Out of stock</option>
          </select>
        </div>
        <div class="admin-form-field">
          <label for="vis-cond">Condition</label>
          <select id="vis-cond" formControlName="condition">
            <option value="new">New</option>
            <option value="refurbished">Refurbished</option>
            <option value="open_box">Open Box</option>
          </select>
        </div>
        <div class="admin-form-field">
          <label for="vis-priority">Display Priority</label>
          <input id="vis-priority" type="number" formControlName="displayPriority" />
        </div>
        <div class="admin-form-field">
          <label for="vis-badge">Optional Promotional Badge</label>
          <input
            id="vis-badge"
            type="text"
            formControlName="badge"
            placeholder="e.g. Limited Edition"
          />
        </div>
      </div>

      <div class="admin-checkbox-row">
        <label class="admin-toggle"
          ><input type="checkbox" formControlName="isFeatured" /> Featured Product</label
        >
        <label class="admin-toggle"
          ><input type="checkbox" formControlName="isNewArrival" /> New Arrival</label
        >
        <label class="admin-toggle"
          ><input type="checkbox" formControlName="isTrending" /> Trending</label
        >
        <label class="admin-toggle"
          ><input type="checkbox" formControlName="isRecommended" /> Recommended</label
        >
        <label class="admin-toggle"
          ><input type="checkbox" formControlName="showOnHomepage" /> Show on Homepage</label
        >
      </div>

      <p class="admin-accounting-note">
        Historical sales metrics (bestseller status, ratings, popularity score) are protected by
        backend policy and cannot be forged via product editing.
      </p>
    </section>
  `,
})
export class ProductStatusComponent {
  public readonly form = input.required<FormGroup>();
}
