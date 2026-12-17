import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-product-seo',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" [formGroup]="form()" aria-label="SEO metadata and discoverability">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">7. SEO Metadata & Search Keywords</h3>
          <p class="admin-panel__subtitle">
            Synced into Angular SSR page metadata and canonical links for search engines.
          </p>
        </div>
        <button type="button" class="admin-btn admin-btn--secondary" (click)="autoFill.emit()">
          Auto-fill from Product
        </button>
      </header>

      <div class="admin-form-grid">
        <div class="admin-form-field admin-form-field--full">
          <label for="seo-title">SEO Title</label>
          <input id="seo-title" type="text" formControlName="seoTitle" maxlength="160" />
        </div>
        <div class="admin-form-field admin-form-field--full">
          <label for="seo-desc">SEO Meta Description</label>
          <textarea
            id="seo-desc"
            rows="2"
            formControlName="seoDescription"
            maxlength="320"
          ></textarea>
        </div>
        <div class="admin-form-field">
          <label for="seo-canonical">Canonical Path / URL</label>
          <input
            id="seo-canonical"
            type="text"
            formControlName="seoCanonicalUrl"
            placeholder="/products/your-slug"
          />
        </div>
        <div class="admin-form-field">
          <label for="seo-og">Open Graph Image URL</label>
          <input id="seo-og" type="text" formControlName="seoOgImage" />
        </div>
        <div class="admin-form-field">
          <label for="seo-tags">Catalog Tags (comma-separated)</label>
          <input
            id="seo-tags"
            type="text"
            formControlName="tagsText"
            placeholder="wireless, studio, anc"
          />
        </div>
        <div class="admin-form-field">
          <label for="seo-keywords">Search Keywords (comma-separated)</label>
          <input
            id="seo-keywords"
            type="text"
            formControlName="keywordsText"
            placeholder="bluetooth headphones, noise cancelling"
          />
        </div>
      </div>
    </section>
  `,
})
export class ProductSeoComponent {
  public readonly form = input.required<FormGroup>();
  public readonly autoFill = output<void>();
}
