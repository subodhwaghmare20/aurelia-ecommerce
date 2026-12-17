import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import type {
  CouponStatus,
  PromotionDiscountMode,
  PromotionType,
} from '../../../../promotions/models/promotion.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminPromotionService } from '../../services/admin-promotion.service';

@Component({
  selector: 'app-admin-promotion-form',
  standalone: true,
  imports: [AdminLayoutComponent, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Promotions"
      [pageTitle]="editId() ? 'Edit Promotional Campaign' : 'Create Promotional Campaign'"
    >
      <div class="admin-toolbar" style="margin-bottom: 1rem">
        <a routerLink="/admin/promotions" class="admin-btn admin-btn--secondary"
          >← Back to Campaigns</a
        >
      </div>

      @if (errorMessage(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }
      @if (successMessage(); as ok) {
        <div class="admin-alert admin-alert--success" role="status">{{ ok }}</div>
      }

      <form class="admin-form-grid" (ngSubmit)="save()">
        <section class="admin-card">
          <h3 class="admin-card__title">Campaign Details & Rule</h3>
          <div class="admin-field">
            <label for="p-name">Campaign Name *</label>
            <input id="p-name" name="name" class="admin-input" [(ngModel)]="name" required />
          </div>
          <div class="admin-field">
            <label for="p-desc">Description</label>
            <textarea
              id="p-desc"
              name="description"
              class="admin-input"
              rows="2"
              [(ngModel)]="description"
            ></textarea>
          </div>
          <div class="admin-field">
            <label for="p-type">Promotion Type</label>
            <select
              id="p-type"
              name="promotionType"
              class="admin-select"
              [(ngModel)]="promotionType"
              (ngModelChange)="syncModeFromType($event)"
            >
              <option value="cart_discount">Cart-level Discount</option>
              <option value="product_discount">Product-specific Discount</option>
              <option value="category_discount">Category-specific Discount</option>
              <option value="brand_discount">Brand-specific Discount</option>
              <option value="buy_x_get_y">Buy X Get Y</option>
              <option value="free_shipping">Free Shipping</option>
            </select>
          </div>

          <div class="admin-field">
            <label for="p-mode">Discount Calculation Mode</label>
            <select id="p-mode" name="discountMode" class="admin-select" [(ngModel)]="discountMode">
              <option value="percentage">Percentage (%)</option>
              <option value="fixed_amount">Fixed Amount (₹)</option>
              <option value="buy_x_get_y">Buy X Get Y</option>
              <option value="free_shipping">Free Shipping</option>
            </select>
          </div>

          @if (discountMode === 'percentage' || discountMode === 'fixed_amount') {
            <div class="admin-field">
              <label for="p-val">{{
                discountMode === 'percentage' ? 'Discount %' : 'Discount Amount (₹)'
              }}</label>
              <input
                id="p-val"
                type="number"
                name="discountValue"
                class="admin-input"
                [(ngModel)]="discountValue"
                min="1"
                step="0.01"
              />
            </div>
          }

          @if (discountMode === 'buy_x_get_y') {
            <div
              style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem"
            >
              <div class="admin-field">
                <label for="p-buy">Buy X</label>
                <input
                  id="p-buy"
                  type="number"
                  name="buyQty"
                  class="admin-input"
                  [(ngModel)]="buyQuantity"
                  min="1"
                />
              </div>
              <div class="admin-field">
                <label for="p-get">Get Y</label>
                <input
                  id="p-get"
                  type="number"
                  name="getQty"
                  class="admin-input"
                  [(ngModel)]="getQuantity"
                  min="1"
                />
              </div>
              <div class="admin-field">
                <label for="p-pct">Off %</label>
                <input
                  id="p-pct"
                  type="number"
                  name="getPct"
                  class="admin-input"
                  [(ngModel)]="getDiscountPercent"
                  min="1"
                  max="100"
                />
              </div>
            </div>
          }

          <div class="admin-field">
            <label for="p-cap">Max Discount Cap (₹, optional)</label>
            <input
              id="p-cap"
              type="number"
              name="maxDiscountRupees"
              class="admin-input"
              [(ngModel)]="maxDiscountRupees"
              min="0"
            />
          </div>
        </section>

        <section class="admin-card">
          <h3 class="admin-card__title">Schedule, Priority & Targeting</h3>
          <div class="admin-field">
            <label for="p-start">Start Date *</label>
            <input
              id="p-start"
              type="datetime-local"
              name="startsAt"
              class="admin-input"
              [(ngModel)]="startsAt"
              required
            />
          </div>
          <div class="admin-field">
            <label for="p-end">End Date *</label>
            <input
              id="p-end"
              type="datetime-local"
              name="expiresAt"
              class="admin-input"
              [(ngModel)]="expiresAt"
              required
            />
          </div>
          <div class="admin-field">
            <label for="p-prio">Priority (higher runs first)</label>
            <input
              id="p-prio"
              type="number"
              name="priority"
              class="admin-input"
              [(ngModel)]="priority"
              min="0"
              max="10000"
            />
          </div>
          <div class="admin-field">
            <label for="p-min">Minimum Purchase (₹)</label>
            <input
              id="p-min"
              type="number"
              name="minPurchaseRupees"
              class="admin-input"
              [(ngModel)]="minPurchaseRupees"
              min="0"
            />
          </div>
          <div class="admin-field">
            <label for="p-prod">Target Product IDs (comma-separated)</label>
            <input
              id="p-prod"
              name="incProd"
              class="admin-input"
              [(ngModel)]="applicableProductsCsv"
            />
          </div>
          <div class="admin-field">
            <label for="p-cat">Target Category IDs (comma-separated)</label>
            <input
              id="p-cat"
              name="incCat"
              class="admin-input"
              [(ngModel)]="applicableCategoriesCsv"
            />
          </div>
          <div class="admin-field">
            <label for="p-brand">Target Brand IDs (comma-separated)</label>
            <input
              id="p-brand"
              name="incBrand"
              class="admin-input"
              [(ngModel)]="applicableBrandsCsv"
            />
          </div>

          <label class="admin-checkbox">
            <input type="checkbox" name="stackable" [(ngModel)]="stackable" />
            Allow stacking with lower-priority automatic campaigns
          </label>
          <label class="admin-checkbox">
            <input type="checkbox" name="showHome" [(ngModel)]="highlightOnHomepage" />
            Highlight banner on Homepage
          </label>
          <label class="admin-checkbox">
            <input type="checkbox" name="showProd" [(ngModel)]="showOnProductPage" />
            Display badge & offer summary on Product Details
          </label>
        </section>

        <section class="admin-card">
          <h3 class="admin-card__title">Display, Banner & Status</h3>
          <div class="admin-field">
            <label for="p-badge">Badge Label (e.g. "FESTIVE 15% OFF")</label>
            <input
              id="p-badge"
              name="badgeText"
              class="admin-input"
              [(ngModel)]="badgeText"
              maxlength="60"
            />
          </div>
          <div class="admin-field">
            <label for="p-cta-lbl">CTA Label</label>
            <input
              id="p-cta-lbl"
              name="ctaLabel"
              class="admin-input"
              [(ngModel)]="ctaLabel"
              placeholder="Shop Offer"
            />
          </div>
          <div class="admin-field">
            <label for="p-cta-url">CTA Link</label>
            <input
              id="p-cta-url"
              name="ctaUrl"
              class="admin-input"
              [(ngModel)]="ctaUrl"
              placeholder="/products"
            />
          </div>
          <div class="admin-field">
            <label for="p-status">Status</label>
            <select id="p-status" name="status" class="admin-select" [(ngModel)]="status">
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          @if (editId()) {
            <div class="admin-field">
              <label for="p-banner">Campaign Banner Image (JPG/PNG/WebP)</label>
              <input
                id="p-banner"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                (change)="onBannerSelected($event)"
              />
              @if (bannerUrl()) {
                <img
                  [src]="bannerUrl()!"
                  [alt]="name"
                  style="max-width: 100%; max-height: 140px; border-radius: 8px; margin-top: 0.5rem"
                />
              }
            </div>
          }

          <div style="margin-top: 1rem; display: flex; gap: 0.75rem">
            <button type="submit" class="admin-btn" [disabled]="saving()">
              {{ saving() ? 'Saving...' : editId() ? 'Save Campaign' : 'Create Campaign' }}
            </button>
            <a routerLink="/admin/promotions" class="admin-btn admin-btn--secondary">Cancel</a>
          </div>
        </section>
      </form>
    </app-admin-layout>
  `,
})
export class AdminPromotionFormComponent implements OnInit {
  private readonly service = inject(AdminPromotionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);

  protected readonly editId = signal<string | null>(null);
  protected readonly bannerUrl = signal<string | null>(null);
  protected readonly saving = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);

  protected name = '';
  protected description = '';
  protected promotionType: PromotionType = 'cart_discount';
  protected discountMode: PromotionDiscountMode = 'percentage';
  protected discountValue = 10;
  protected maxDiscountRupees: number | null = null;
  protected buyQuantity = 1;
  protected getQuantity = 1;
  protected getDiscountPercent = 100;
  protected minPurchaseRupees = 0;
  protected priority = 100;
  protected stackable = true;
  protected status: CouponStatus = 'active';
  protected badgeText = '';
  protected ctaLabel = '';
  protected ctaUrl = '';
  protected highlightOnHomepage = false;
  protected showOnProductPage = true;
  protected startsAt = new Date().toISOString().slice(0, 16);
  protected expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  protected applicableProductsCsv = '';
  protected applicableCategoriesCsv = '';
  protected applicableBrandsCsv = '';

  public ngOnInit(): void {
    const id = this.route.snapshot?.paramMap?.get('promotionId');
    if (id) {
      this.editId.set(id);
      if (this.platformService.isBrowser) {
        this.service.getCampaignById(id).subscribe({
          next: (p) => {
            this.name = p.name;
            this.description = p.description;
            this.promotionType = p.promotionType;
            this.discountMode = p.discountMode;
            this.discountValue = p.discountValue;
            this.maxDiscountRupees = p.maxDiscount;
            this.buyQuantity = p.buyQuantity ?? 1;
            this.getQuantity = p.getQuantity ?? 1;
            this.getDiscountPercent = p.getDiscountPercent ?? 100;
            this.minPurchaseRupees = p.minPurchase;
            this.priority = p.priority;
            this.stackable = p.stackable;
            this.status = p.status;
            this.startsAt = p.startsAt.slice(0, 16);
            this.expiresAt = p.expiresAt.slice(0, 16);
            this.badgeText = p.displayConfig.badgeText ?? '';
            this.ctaLabel = p.displayConfig.ctaLabel ?? '';
            this.ctaUrl = p.displayConfig.ctaUrl ?? '';
            this.highlightOnHomepage = p.displayConfig.highlightOnHomepage;
            this.showOnProductPage = p.displayConfig.showOnProductPage;
            this.applicableProductsCsv = p.applicableProductIds.join(', ');
            this.applicableCategoriesCsv = p.applicableCategoryIds.join(', ');
            this.applicableBrandsCsv = p.applicableBrandIds.join(', ');
            this.bannerUrl.set(p.bannerImage?.url ?? null);
          },
          error: (err) => this.errorMessage.set(err?.error?.message ?? 'Unable to load campaign.'),
        });
      }
    }
  }

  protected syncModeFromType(next: PromotionType): void {
    if (next === 'buy_x_get_y') this.discountMode = 'buy_x_get_y';
    else if (next === 'free_shipping') this.discountMode = 'free_shipping';
    else if (this.discountMode === 'buy_x_get_y' || this.discountMode === 'free_shipping') {
      this.discountMode = 'percentage';
    }
  }

  protected onBannerSelected(evt: Event): void {
    const id = this.editId();
    const file = (evt.target as HTMLInputElement).files?.[0];
    if (!id || !file) return;
    this.service.uploadBanner(id, file, this.name).subscribe({
      next: (updated) => {
        this.bannerUrl.set(updated.bannerImage?.url ?? null);
        this.successMessage.set('Campaign banner uploaded.');
      },
      error: (err) => this.errorMessage.set(err?.error?.message ?? 'Banner upload failed.'),
    });
  }

  private splitCsv(csv: string): string[] {
    return csv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  protected save(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const payload: Record<string, unknown> = {
      name: this.name.trim(),
      description: this.description.trim(),
      promotionType: this.promotionType,
      discountMode: this.discountMode,
      discountValue:
        this.discountMode === 'percentage' || this.discountMode === 'fixed_amount'
          ? Number(this.discountValue)
          : 0,
      discountValuePaise:
        this.discountMode === 'fixed_amount'
          ? Math.round(Number(this.discountValue) * 100)
          : undefined,
      maxDiscountPaise:
        this.maxDiscountRupees && this.maxDiscountRupees > 0
          ? Math.round(Number(this.maxDiscountRupees) * 100)
          : null,
      buyQuantity: this.discountMode === 'buy_x_get_y' ? this.buyQuantity : null,
      getQuantity: this.discountMode === 'buy_x_get_y' ? this.getQuantity : null,
      getDiscountPercent: this.discountMode === 'buy_x_get_y' ? this.getDiscountPercent : null,
      minPurchasePaise: Math.round(Number(this.minPurchaseRupees || 0) * 100),
      applicableProductIds: this.splitCsv(this.applicableProductsCsv),
      applicableCategoryIds: this.splitCsv(this.applicableCategoriesCsv),
      applicableBrandIds: this.splitCsv(this.applicableBrandsCsv),
      startsAt: new Date(this.startsAt).toISOString(),
      expiresAt: new Date(this.expiresAt).toISOString(),
      priority: Number(this.priority || 100),
      stackable: this.stackable,
      status: this.status,
      displayConfig: {
        badgeText: this.badgeText.trim() || null,
        highlightOnHomepage: this.highlightOnHomepage,
        showOnProductPage: this.showOnProductPage,
        ctaLabel: this.ctaLabel.trim() || null,
        ctaUrl: this.ctaUrl.trim() || null,
      },
    };

    const id = this.editId();
    const obs = id
      ? this.service.updateCampaign(id, payload)
      : this.service.createCampaign(payload);
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.successMessage.set(
          id ? 'Campaign updated successfully.' : 'Campaign created successfully.',
        );
        if (!id) void this.router.navigate(['/admin/promotions']);
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to save campaign.');
      },
    });
  }
}
