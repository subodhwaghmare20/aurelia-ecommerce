import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import type {
  CouponDiscountType,
  CouponStatus,
} from '../../../../promotions/models/promotion.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminCouponService } from '../../services/admin-coupon.service';

@Component({
  selector: 'app-admin-coupon-form',
  standalone: true,
  imports: [AdminLayoutComponent, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Promotions"
      [pageTitle]="editId() ? 'Edit Coupon' : 'Create Coupon'"
    >
      <div class="admin-toolbar" style="margin-bottom: 1rem">
        <a routerLink="/admin/coupons" class="admin-btn admin-btn--secondary">← Back to Coupons</a>
      </div>

      @if (errorMessage(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }
      @if (successMessage(); as ok) {
        <div class="admin-alert admin-alert--success" role="status">{{ ok }}</div>
      }

      @if (loading()) {
        <div class="admin-card">Loading coupon configuration...</div>
      } @else {
        <form class="admin-form-grid" (ngSubmit)="save()">
          <!-- 1. Basic Information -->
          <section class="admin-card">
            <h3 class="admin-card__title">1. Basic Information</h3>
            <div class="admin-field">
              <label for="c-name">Coupon Name *</label>
              <input
                id="c-name"
                name="name"
                class="admin-input"
                [(ngModel)]="name"
                required
                minlength="2"
                maxlength="120"
              />
            </div>

            <div class="admin-field">
              <label for="c-code">Coupon Code</label>
              <div style="display: flex; gap: 0.5rem">
                <input
                  id="c-code"
                  name="code"
                  class="admin-input"
                  [(ngModel)]="code"
                  [disabled]="autoGenerateCode || bulkCount > 1"
                  placeholder="e.g. SAVE10"
                  maxlength="40"
                />
                @if (!editId()) {
                  <button
                    type="button"
                    class="admin-btn admin-btn--secondary"
                    (click)="generateRandomPreview()"
                  >
                    Random
                  </button>
                }
              </div>
            </div>

            @if (!editId()) {
              <div class="admin-field" style="display: flex; gap: 1rem; flex-wrap: wrap">
                <label class="admin-checkbox">
                  <input type="checkbox" name="autoGen" [(ngModel)]="autoGenerateCode" />
                  Auto-generate unique code on server
                </label>
                <div>
                  <label for="c-bulk" style="font-size: 0.8rem">Bulk Batch Count (1–100)</label>
                  <input
                    id="c-bulk"
                    type="number"
                    name="bulkCount"
                    class="admin-input"
                    [(ngModel)]="bulkCount"
                    min="1"
                    max="100"
                    style="width: 100px"
                  />
                </div>
              </div>
            }

            <div class="admin-field">
              <label for="c-desc">Description</label>
              <textarea
                id="c-desc"
                name="description"
                class="admin-input"
                rows="2"
                [(ngModel)]="description"
              ></textarea>
            </div>
          </section>

          <!-- 2. Discount Configuration -->
          <section class="admin-card">
            <h3 class="admin-card__title">2. Discount Configuration</h3>
            <div class="admin-field">
              <label for="c-type">Discount Type *</label>
              <select
                id="c-type"
                name="discountType"
                class="admin-select"
                [(ngModel)]="discountType"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_amount">Fixed Amount (₹)</option>
                <option value="free_shipping">Free Shipping</option>
              </select>
            </div>

            @if (discountType !== 'free_shipping') {
              <div class="admin-field">
                <label for="c-val">
                  {{
                    discountType === 'percentage'
                      ? 'Discount Percentage (1–100) *'
                      : 'Discount Amount (₹) *'
                  }}
                </label>
                <input
                  id="c-val"
                  type="number"
                  name="discountValue"
                  class="admin-input"
                  [(ngModel)]="discountValue"
                  min="1"
                  step="0.01"
                  required
                />
              </div>
            }

            @if (discountType === 'percentage') {
              <div class="admin-field">
                <label for="c-cap">Maximum Discount Cap (₹, optional)</label>
                <input
                  id="c-cap"
                  type="number"
                  name="maxDiscountRupees"
                  class="admin-input"
                  [(ngModel)]="maxDiscountRupees"
                  min="0"
                />
              </div>
            }
          </section>

          <!-- 3. Product / Category / Brand Eligibility -->
          <section class="admin-card">
            <h3 class="admin-card__title">3. Product / Category / Brand Eligibility</h3>
            <p class="admin-help">
              Leave empty to apply site-wide; paste comma-separated Mongo ObjectIds for scoped
              targeting or exclusions.
            </p>
            <div class="admin-field">
              <label for="c-inc-prod">Applicable Product IDs</label>
              <input
                id="c-inc-prod"
                name="incProd"
                class="admin-input"
                [(ngModel)]="applicableProductsCsv"
                placeholder="id1, id2"
              />
            </div>
            <div class="admin-field">
              <label for="c-inc-cat">Applicable Category IDs</label>
              <input
                id="c-inc-cat"
                name="incCat"
                class="admin-input"
                [(ngModel)]="applicableCategoriesCsv"
                placeholder="id1, id2"
              />
            </div>
            <div class="admin-field">
              <label for="c-inc-brand">Applicable Brand IDs</label>
              <input
                id="c-inc-brand"
                name="incBrand"
                class="admin-input"
                [(ngModel)]="applicableBrandsCsv"
                placeholder="id1, id2"
              />
            </div>
            <div class="admin-field">
              <label for="c-exc-prod">Excluded Product IDs</label>
              <input
                id="c-exc-prod"
                name="excProd"
                class="admin-input"
                [(ngModel)]="excludedProductsCsv"
                placeholder="id1, id2"
              />
            </div>
          </section>

          <!-- 4 & 5. Minimum Conditions & Usage Restrictions -->
          <section class="admin-card">
            <h3 class="admin-card__title">4. Minimum Conditions & 5. Usage Limits</h3>
            <div class="admin-field">
              <label for="c-min-cart">Minimum Cart Amount (₹)</label>
              <input
                id="c-min-cart"
                type="number"
                name="minCartRupees"
                class="admin-input"
                [(ngModel)]="minCartRupees"
                min="0"
              />
            </div>
            <div class="admin-field">
              <label for="c-min-qty">Minimum Eligible Item Count</label>
              <input
                id="c-min-qty"
                type="number"
                name="minItemCount"
                class="admin-input"
                [(ngModel)]="minItemCount"
                min="0"
              />
            </div>
            <div class="admin-field">
              <label for="c-tot-limit">Total Usage Limit (blank = unlimited)</label>
              <input
                id="c-tot-limit"
                type="number"
                name="totalUsageLimit"
                class="admin-input"
                [(ngModel)]="totalUsageLimit"
                min="1"
              />
            </div>
            <div class="admin-field">
              <label for="c-cust-limit">Per-Customer Usage Limit (blank = unlimited)</label>
              <input
                id="c-cust-limit"
                type="number"
                name="perCustomerUsageLimit"
                class="admin-input"
                [(ngModel)]="perCustomerUsageLimit"
                min="1"
              />
            </div>
          </section>

          <!-- 6 & 7. Customer Eligibility & Stacking Rules -->
          <section class="admin-card">
            <h3 class="admin-card__title">6. Customer Eligibility & 7. Stacking</h3>
            <label class="admin-checkbox">
              <input type="checkbox" name="firstOrderOnly" [(ngModel)]="firstOrderOnly" />
              First-order customers only
            </label>
            <label class="admin-checkbox">
              <input type="checkbox" name="newCustomerOnly" [(ngModel)]="newCustomerOnly" />
              New accounts only (registered within 30 days, 0 orders)
            </label>
            <label class="admin-checkbox">
              <input type="checkbox" name="isStackable" [(ngModel)]="isStackable" />
              Stackable with other stackable coupons
            </label>
            <label class="admin-checkbox">
              <input
                type="checkbox"
                name="stackWithAutoCampaigns"
                [(ngModel)]="stackWithAutoCampaigns"
              />
              Allow combining with automatic campaigns
            </label>
            <div class="admin-field" style="margin-top: 0.75rem">
              <label for="c-cust-ids">Restricted Customer IDs (comma-separated, optional)</label>
              <input
                id="c-cust-ids"
                name="allowedCustomerIdsCsv"
                class="admin-input"
                [(ngModel)]="allowedCustomerIdsCsv"
              />
            </div>
          </section>

          <!-- 8 & 9. Validity Period & Publication -->
          <section class="admin-card">
            <h3 class="admin-card__title">8. Validity Period & 9. Publication</h3>
            <div class="admin-field">
              <label for="c-start">Start Date *</label>
              <input
                id="c-start"
                type="datetime-local"
                name="startsAt"
                class="admin-input"
                [(ngModel)]="startsAt"
                required
              />
            </div>
            <div class="admin-field">
              <label for="c-end">Expiration Date *</label>
              <input
                id="c-end"
                type="datetime-local"
                name="expiresAt"
                class="admin-input"
                [(ngModel)]="expiresAt"
                required
              />
            </div>
            <div class="admin-field">
              <label for="c-status">Status</label>
              <select id="c-status" name="status" class="admin-select" [(ngModel)]="status">
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="expired">Expired</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <label class="admin-checkbox">
              <input type="checkbox" name="isPubliclyListed" [(ngModel)]="isPubliclyListed" />
              Show publicly on storefront & eligible product pages
            </label>

            <div style="margin-top: 1rem; display: flex; gap: 0.75rem">
              <button type="submit" class="admin-btn" [disabled]="saving()">
                {{ saving() ? 'Saving...' : editId() ? 'Save Changes' : 'Create Coupon' }}
              </button>
              <a routerLink="/admin/coupons" class="admin-btn admin-btn--secondary">Cancel</a>
            </div>
          </section>
        </form>
      }
    </app-admin-layout>
  `,
})
export class AdminCouponFormComponent implements OnInit {
  private readonly service = inject(AdminCouponService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);

  protected readonly editId = signal<string | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly saving = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);

  protected name = '';
  protected code = '';
  protected autoGenerateCode = false;
  protected bulkCount = 1;
  protected description = '';
  protected discountType: CouponDiscountType = 'percentage';
  protected discountValue = 10;
  protected maxDiscountRupees: number | null = null;
  protected minCartRupees = 0;
  protected minItemCount = 0;
  protected totalUsageLimit: number | null = null;
  protected perCustomerUsageLimit: number | null = null;
  protected firstOrderOnly = false;
  protected newCustomerOnly = false;
  protected isStackable = false;
  protected stackWithAutoCampaigns = true;
  protected isPubliclyListed = false;
  protected status: CouponStatus = 'active';
  protected startsAt = new Date().toISOString().slice(0, 16);
  protected expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  protected applicableProductsCsv = '';
  protected applicableCategoriesCsv = '';
  protected applicableBrandsCsv = '';
  protected excludedProductsCsv = '';
  protected allowedCustomerIdsCsv = '';

  public ngOnInit(): void {
    const id = this.route.snapshot?.paramMap?.get('couponId');
    if (id) {
      this.editId.set(id);
      if (this.platformService.isBrowser) {
        this.loading.set(true);
        this.service.getCouponById(id).subscribe({
          next: (c) => {
            this.name = c.name;
            this.code = c.code;
            this.description = c.description;
            this.discountType = c.discountType;
            this.discountValue = c.discountValue;
            this.maxDiscountRupees = c.maxDiscount;
            this.minCartRupees = c.minCartAmount;
            this.minItemCount = c.minItemCount;
            this.totalUsageLimit = c.totalUsageLimit;
            this.perCustomerUsageLimit = c.perCustomerUsageLimit;
            this.firstOrderOnly = c.firstOrderOnly;
            this.newCustomerOnly = c.newCustomerOnly;
            this.isStackable = c.isStackable;
            this.stackWithAutoCampaigns = c.stackWithAutoCampaigns;
            this.isPubliclyListed = c.isPubliclyListed;
            this.status = c.status;
            this.startsAt = c.startsAt.slice(0, 16);
            this.expiresAt = c.expiresAt.slice(0, 16);
            this.applicableProductsCsv = c.applicableProductIds.join(', ');
            this.applicableCategoriesCsv = c.applicableCategoryIds.join(', ');
            this.applicableBrandsCsv = c.applicableBrandIds.join(', ');
            this.excludedProductsCsv = c.excludedProductIds.join(', ');
            this.allowedCustomerIdsCsv = c.allowedCustomerIds.join(', ');
            this.loading.set(false);
          },
          error: (err) => {
            this.loading.set(false);
            this.errorMessage.set(err?.error?.message ?? 'Unable to load coupon.');
          },
        });
      }
    }
  }

  protected generateRandomPreview(): void {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'AURELIA-';
    for (let i = 0; i < 6; i += 1) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    this.code = out;
  }

  private splitCsv(csv: string): string[] {
    return csv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  protected save(): void {
    if (this.saving()) return;
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.saving.set(true);

    const payload: Record<string, unknown> = {
      name: this.name.trim(),
      description: this.description.trim(),
      discountType: this.discountType,
      discountValue: this.discountType === 'free_shipping' ? 0 : Number(this.discountValue),
      discountValuePaise:
        this.discountType === 'fixed_amount'
          ? Math.round(Number(this.discountValue) * 100)
          : undefined,
      maxDiscountPaise:
        this.discountType === 'percentage' &&
        this.maxDiscountRupees !== null &&
        this.maxDiscountRupees > 0
          ? Math.round(Number(this.maxDiscountRupees) * 100)
          : null,
      minCartAmountPaise: Math.round(Number(this.minCartRupees || 0) * 100),
      minItemCount: Number(this.minItemCount || 0),
      applicableProductIds: this.splitCsv(this.applicableProductsCsv),
      applicableCategoryIds: this.splitCsv(this.applicableCategoriesCsv),
      applicableBrandIds: this.splitCsv(this.applicableBrandsCsv),
      excludedProductIds: this.splitCsv(this.excludedProductsCsv),
      allowedCustomerIds: this.splitCsv(this.allowedCustomerIdsCsv),
      startsAt: new Date(this.startsAt).toISOString(),
      expiresAt: new Date(this.expiresAt).toISOString(),
      totalUsageLimit: this.totalUsageLimit || null,
      perCustomerUsageLimit: this.perCustomerUsageLimit || null,
      firstOrderOnly: this.firstOrderOnly,
      newCustomerOnly: this.newCustomerOnly,
      isStackable: this.isStackable,
      stackWithAutoCampaigns: this.stackWithAutoCampaigns,
      isPubliclyListed: this.isPubliclyListed,
      status: this.status,
    };

    const id = this.editId();
    if (id) {
      if (this.code.trim()) payload['code'] = this.code.trim().toUpperCase();
      this.service.updateCoupon(id, payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.successMessage.set('Coupon updated successfully.');
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to update coupon.');
        },
      });
    } else {
      payload['autoGenerateCode'] = this.autoGenerateCode;
      payload['bulkCount'] = this.bulkCount;
      if (!this.autoGenerateCode && this.bulkCount === 1 && this.code.trim()) {
        payload['code'] = this.code.trim().toUpperCase();
      }
      this.service.createCoupon(payload).subscribe({
        next: (res) => {
          this.saving.set(false);
          this.successMessage.set(
            res.coupons.length > 1
              ? `Generated ${res.coupons.length} unique coupon codes.`
              : `Created coupon ${res.coupon.code}.`,
          );
          void this.router.navigate(['/admin/coupons']);
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to create coupon.');
        },
      });
    }
  }
}
