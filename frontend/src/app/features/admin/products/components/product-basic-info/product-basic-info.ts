import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { ApiBrand, ApiCategory } from '../../../../../core/models/catalog.model';

@Component({
  selector: 'app-product-basic-info',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="admin-panel"
      [formGroup]="form()"
      aria-label="Basic product details and categorization"
    >
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">1. Basic Information & Classification</h3>
          <p class="admin-panel__subtitle">
            Core identity, URL slug, SKU, category hierarchy, and brand assignment.
          </p>
        </div>
      </header>

      <div class="admin-form-grid">
        <div class="admin-form-field admin-form-field--full">
          <label for="prod-name">Product Name *</label>
          <input
            id="prod-name"
            type="text"
            formControlName="name"
            (input)="nameChanged.emit()"
            placeholder="e.g. Aurelia Studio Wireless ANC Headphones"
          />
          @if (form().get('name')?.touched && form().get('name')?.invalid) {
            <span class="admin-field-error">Product name (2–200 characters) is required.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="prod-slug">URL Slug *</label>
          <input
            id="prod-slug"
            type="text"
            formControlName="slug"
            (input)="slugManuallyEdited.emit()"
            placeholder="aurelia-studio-wireless-anc-headphones"
          />
          @if (form().get('slug')?.touched && form().get('slug')?.invalid) {
            <span class="admin-field-error">Lowercase letters, numbers, and hyphens only.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="prod-sku">SKU *</label>
          <input id="prod-sku" type="text" formControlName="sku" placeholder="AUR-HD-401" />
          @if (form().get('sku')?.touched && form().get('sku')?.invalid) {
            <span class="admin-field-error">Uppercase alphanumeric SKU (2–64 chars) required.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="prod-type">Product Type *</label>
          <select id="prod-type" formControlName="productType">
            <option value="physical">Physical Product</option>
            <option value="digital">Digital Product</option>
            <option value="bundle">Bundle</option>
          </select>
        </div>

        <div class="admin-form-field">
          <label for="prod-category">Primary Category *</label>
          <select id="prod-category" formControlName="categoryId">
            <option value="">Select category…</option>
            @for (cat of categories(); track cat.id) {
              <option [value]="cat.id">{{ cat.name }}</option>
            }
          </select>
          @if (form().get('categoryId')?.touched && form().get('categoryId')?.invalid) {
            <span class="admin-field-error">Primary category is required.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="prod-subcategory">Subcategory</label>
          <select id="prod-subcategory" formControlName="subcategoryId">
            <option value="">None / Top-level</option>
            @for (sub of availableSubcategories(); track sub.id) {
              <option [value]="sub.id">{{ sub.name }}</option>
            }
          </select>
        </div>

        <div class="admin-form-field">
          <label for="prod-brand">Brand *</label>
          <select id="prod-brand" formControlName="brandId">
            <option value="">Select brand…</option>
            @for (br of brands(); track br.id) {
              <option [value]="br.id">{{ br.name }}</option>
            }
          </select>
          @if (form().get('brandId')?.touched && form().get('brandId')?.invalid) {
            <span class="admin-field-error">Brand is required.</span>
          }
        </div>

        <div class="admin-form-field">
          <label for="prod-model">Model Number</label>
          <input
            id="prod-model"
            type="text"
            formControlName="modelNumber"
            placeholder="M-2026-PRO"
          />
        </div>

        <div class="admin-form-field">
          <label for="prod-barcode">Barcode / EAN / UPC</label>
          <input
            id="prod-barcode"
            type="text"
            formControlName="barcode"
            placeholder="8901234567890"
          />
        </div>

        <div class="admin-form-field">
          <label for="prod-origin">Country of Origin</label>
          <input id="prod-origin" type="text" formControlName="countryOfOrigin" />
        </div>

        <div class="admin-form-field">
          <label for="prod-mfg-name">Manufacturer Name</label>
          <input id="prod-mfg-name" type="text" formControlName="manufacturerName" />
        </div>

        <div class="admin-form-field">
          <label for="prod-mfg-contact">Manufacturer Contact</label>
          <input id="prod-mfg-contact" type="text" formControlName="manufacturerContactDetails" />
        </div>

        <div class="admin-form-field admin-form-field--full">
          <label for="prod-short-desc">Short Description *</label>
          <textarea
            id="prod-short-desc"
            rows="2"
            formControlName="shortDescription"
            placeholder="Concise 10–400 character summary shown in cards and search results."
          ></textarea>
          @if (form().get('shortDescription')?.touched && form().get('shortDescription')?.invalid) {
            <span class="admin-field-error">Short description (10–400 chars) is required.</span>
          }
        </div>

        <div class="admin-form-field admin-form-field--full">
          <label for="prod-full-desc">Full Description *</label>
          <textarea
            id="prod-full-desc"
            rows="5"
            formControlName="fullDescription"
            placeholder="Comprehensive product highlights, materials, and customer guidance (min 20 chars)."
          ></textarea>
          @if (form().get('fullDescription')?.touched && form().get('fullDescription')?.invalid) {
            <span class="admin-field-error">Full description (20–5000 chars) is required.</span>
          }
        </div>
      </div>
    </section>
  `,
})
export class ProductBasicInfoComponent {
  public readonly form = input.required<FormGroup>();
  public readonly categories = input<readonly ApiCategory[]>([]);
  public readonly brands = input<readonly ApiBrand[]>([]);
  public readonly selectedCategoryId = input<string>('');

  public readonly nameChanged = output<void>();
  public readonly slugManuallyEdited = output<void>();

  protected readonly availableSubcategories = computed(() => {
    const selectedId = this.selectedCategoryId();
    const match = this.categories().find((c) => c.id === selectedId);
    return match?.subcategories ?? [];
  });
}
