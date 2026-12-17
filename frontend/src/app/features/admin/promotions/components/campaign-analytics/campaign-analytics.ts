import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import { PricingService } from '../../../../promotions/services/pricing.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { PromotionAnalyticsResponse } from '../../models/admin-promotion.model';
import { AdminPromotionService } from '../../services/admin-promotion.service';

@Component({
  selector: 'app-campaign-analytics',
  standalone: true,
  imports: [AdminLayoutComponent, RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Promotions" pageTitle="Promotion & Coupon Analytics">
      <div class="admin-toolbar" style="margin-bottom: 1rem">
        <a routerLink="/admin/promotions" class="admin-btn admin-btn--secondary"
          >← Back to Campaigns</a
        >
        <a routerLink="/admin/coupons" class="admin-btn admin-btn--secondary">Manage Coupons</a>
      </div>

      @if (errorMessage(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (loading()) {
        <div class="admin-card">Loading analytics...</div>
      } @else if (analytics(); as data) {
        <div class="admin-kpi-grid" style="margin-bottom: 1.25rem">
          <div class="admin-card">
            <div class="admin-kpi__label">Active Coupons</div>
            <div class="admin-kpi__value">
              {{ data.overview.activeCoupons }} / {{ data.overview.totalCoupons }}
            </div>
          </div>
          <div class="admin-card">
            <div class="admin-kpi__label">Confirmed Redemptions</div>
            <div class="admin-kpi__value">{{ data.overview.confirmedCouponRedemptions }}</div>
          </div>
          <div class="admin-card">
            <div class="admin-kpi__label">Total Coupon Discount</div>
            <div class="admin-kpi__value">
              {{ pricing.formatInr(data.overview.totalCouponDiscount) }}
            </div>
          </div>
          <div class="admin-card">
            <div class="admin-kpi__label">Automatic Offer Discount</div>
            <div class="admin-kpi__value">
              {{ pricing.formatInr(data.overview.totalAutomaticDiscount) }}
            </div>
          </div>
        </div>

        <div class="admin-card admin-table-wrap">
          <h3 class="admin-card__title">Campaign Performance Breakdown</h3>
          @if (data.campaigns.length === 0) {
            <p>No active or historical campaigns found.</p>
          } @else {
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Redemptions</th>
                  <th>Confirmed Orders</th>
                  <th>Total Discount Given</th>
                  <th>Revenue Influenced</th>
                  <th>Remaining Capacity</th>
                  <th>Expires</th>
                </tr>
              </thead>
              <tbody>
                @for (row of data.campaigns; track row.campaignId) {
                  <tr>
                    <td>
                      <strong>{{ row.name }}</strong>
                    </td>
                    <td>{{ row.promotionType }}</td>
                    <td>
                      <span class="admin-badge">{{ row.status }}</span>
                    </td>
                    <td>{{ row.totalRedemptions }}</td>
                    <td>{{ row.confirmedOrders }}</td>
                    <td>{{ pricing.formatInr(row.totalDiscount) }}</td>
                    <td>{{ pricing.formatInr(row.totalRevenueInfluenced) }}</td>
                    <td>{{ row.remainingCapacity !== null ? row.remainingCapacity : '∞' }}</td>
                    <td>
                      <small>{{ row.expiresAt | date: 'mediumDate' }}</small>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      }
    </app-admin-layout>
  `,
})
export class CampaignAnalyticsComponent implements OnInit {
  private readonly service = inject(AdminPromotionService);
  private readonly platformService = inject(PlatformService);
  protected readonly pricing = inject(PricingService);

  protected readonly analytics = signal<PromotionAnalyticsResponse | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.loading.set(true);
      this.service.getAnalytics().subscribe({
        next: (data) => {
          this.analytics.set(data);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to load promotion analytics.');
        },
      });
    }
  }
}
