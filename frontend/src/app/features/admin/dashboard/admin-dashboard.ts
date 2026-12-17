import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../core/services/platform.service';
import { SeoService } from '../../../core/services/seo.service';
import { AdminLayoutComponent } from '../layout/admin-layout';
import type {
  DashboardSummaryResponse,
  DateRangeFilterState,
} from '../models/admin-analytics.models';
import { AdminAnalyticsService } from '../services/admin-analytics.service';
import { AdminChartComponent, type AdminChartDatum } from '../shared/admin-chart';
import { AdminDateFilterComponent } from '../shared/admin-date-filter';
import { AdminEmptyStateComponent } from '../shared/admin-empty-state';
import { AdminStatCardComponent } from '../shared/admin-stat-card';

@Component({
  selector: 'app-admin-dashboard-page',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    RouterLink,
    AdminLayoutComponent,
    AdminDateFilterComponent,
    AdminStatCardComponent,
    AdminChartComponent,
    AdminEmptyStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Dashboard" pageTitle="Executive Overview">
      <div class="admin-page">
        <div class="admin-page__intro">
          <div>
            <p class="admin-page__lead">
              Live commercial performance, fulfillment queues, catalog alerts, and moderation
              signals sourced directly from MongoDB.
            </p>
          </div>
          <div class="admin-page__quick-links">
            <a routerLink="/admin/analytics" class="admin-btn admin-btn--secondary">
              Explore Analytics
            </a>
            <a routerLink="/admin/reports" class="admin-btn admin-btn--primary">
              Reports & CSV Export
            </a>
          </div>
        </div>

        <app-admin-date-filter
          [filter]="filter()"
          [loading]="loading()"
          (filterChange)="onFilterChange($event)"
          (refreshRequested)="loadSummary(true)"
        />

        @if (errorMessage(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">
            <span>{{ err }}</span>
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              (click)="loadSummary(true)"
            >
              Retry
            </button>
          </div>
        }

        @if (loading() && !summary()) {
          <div class="admin-skeleton-grid" aria-label="Loading dashboard summary">
            @for (item of [1, 2, 3, 4, 5, 6]; track item) {
              <div class="admin-skeleton-card"></div>
            }
          </div>
        } @else if (summary(); as data) {
          <section class="admin-meta-strip" aria-label="Accounting scope and cache status">
            <span>
              Window: <strong>{{ data.range.label }}</strong> ({{ data.range.timezone }})
            </span>
            <span>
              Payment Scope:
              <strong>
                {{
                  data.accountingRules.excludeTestPayments
                    ? 'Live transactions only'
                    : 'Includes test mode'
                }}
              </strong>
            </span>
            <span>Updated {{ data.generatedAt | date: 'shortTime' }}</span>
          </section>

          <section class="admin-kpi-grid" aria-label="Key business metrics">
            <app-admin-stat-card
              label="Net Revenue"
              format="currency"
              [metric]="data.kpis.totalRevenue"
              tone="accent"
              [badge]="data.accountingRules.currency"
            />
            <app-admin-stat-card
              label="Gross Verified Revenue"
              format="currency"
              [metric]="data.kpis.grossRevenue"
            />
            <app-admin-stat-card
              label="Refunded Amount"
              format="currency"
              [metric]="data.kpis.refundedAmount"
              [invertTrend]="true"
              tone="warning"
            />
            <app-admin-stat-card label="Total Orders" [metric]="data.kpis.totalOrders" />
            <app-admin-stat-card
              label="Completed Orders"
              [metric]="data.kpis.completedOrders"
              tone="success"
            />
            <app-admin-stat-card
              label="Cancelled Orders"
              [metric]="data.kpis.cancelledOrders"
              [invertTrend]="true"
              tone="danger"
            />
            <app-admin-stat-card
              label="Average Order Value"
              format="currency"
              [metric]="data.kpis.averageOrderValue"
            />
            <app-admin-stat-card label="Total Customers" [metric]="data.kpis.totalCustomers" />
            <app-admin-stat-card label="New Customers" [metric]="data.kpis.newCustomers" />
            <app-admin-stat-card
              label="Repeat Purchasers"
              [metric]="data.kpis.repeatPurchaseCustomers"
              subtitle=">= 2 qualifying paid orders"
            />
            <app-admin-stat-card
              label="Active Catalog Products"
              [value]="data.kpis.activeProducts"
              subtitle="Published & active SKUs"
            />
            <app-admin-stat-card
              label="Inventory Alerts"
              [value]="data.kpis.lowStockProductsCount + data.kpis.outOfStockProductsCount"
              [subtitle]="
                data.kpis.lowStockProductsCount +
                ' low · ' +
                data.kpis.outOfStockProductsCount +
                ' out of stock'
              "
              tone="warning"
            />
            <app-admin-stat-card
              label="Pending Fulfillment"
              [value]="data.kpis.pendingOrdersCount"
              subtitle="Awaiting dispatch"
            />
            <app-admin-stat-card
              label="Failed Payments"
              [value]="data.kpis.failedPaymentsCount"
              subtitle="In selected range"
              tone="danger"
            />
          </section>

          <section class="admin-charts-grid" aria-label="Revenue and order performance charts">
            <app-admin-chart
              title="Net Revenue Trend"
              subtitle="Verified captured revenue minus refunds"
              chartType="line"
              valueFormat="currency"
              [data]="revenueChartData()"
            />
            <app-admin-chart
              title="Order Volume Trend"
              subtitle="Orders created per period bucket"
              chartType="bar"
              [data]="ordersChartData()"
            />
            <app-admin-chart
              title="Orders by Fulfillment Status"
              chartType="donut"
              [data]="orderStatusChartData()"
            />
            <app-admin-chart
              title="Sales Revenue by Category"
              chartType="horizontal-bar"
              valueFormat="currency"
              [data]="categoryChartData()"
            />
          </section>

          <section class="admin-split-grid">
            <article class="admin-panel">
              <header class="admin-panel__header">
                <div>
                  <h3 class="admin-panel__title">Top Selling Products</h3>
                  <p class="admin-panel__subtitle">Ranked by revenue in selected window</p>
                </div>
                <a
                  routerLink="/admin/analytics"
                  [queryParams]="{ tab: 'products' }"
                  class="admin-link"
                >
                  View all →
                </a>
              </header>

              @if (data.topSellingProducts.length === 0) {
                <app-admin-empty-state title="No product sales in window" />
              } @else {
                <div class="admin-table-scroll">
                  <table class="admin-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Units</th>
                        <th>Revenue</th>
                        <th>Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (prod of data.topSellingProducts; track prod.productId) {
                        <tr>
                          <td>
                            <div class="admin-cell-primary">{{ prod.name }}</div>
                            <div class="admin-cell-sub">
                              {{ prod.sku }} · {{ prod.categoryName }}
                            </div>
                          </td>
                          <td>{{ prod.unitsSold }}</td>
                          <td>{{ prod.revenue | currency: 'INR' : 'symbol' : '1.0-0' }}</td>
                          <td>
                            <span class="admin-status-pill" [attr.data-status]="prod.availability">
                              {{ prod.stockCount }} left
                            </span>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </article>

            <article class="admin-panel">
              <header class="admin-panel__header">
                <div>
                  <h3 class="admin-panel__title">Recent Orders</h3>
                  <p class="admin-panel__subtitle">Latest orders matching selected period</p>
                </div>
                <a
                  routerLink="/admin/reports"
                  [queryParams]="{ type: 'orders' }"
                  class="admin-link"
                >
                  Order report →
                </a>
              </header>

              @if (data.recentOrders.length === 0) {
                <app-admin-empty-state title="No orders recorded in this range" />
              } @else {
                <div class="admin-table-scroll">
                  <table class="admin-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Status</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (ord of data.recentOrders; track ord.id) {
                        <tr>
                          <td>
                            <div class="admin-cell-primary">{{ ord.orderNumber }}</div>
                            <div class="admin-cell-sub">{{ ord.createdAt | date: 'short' }}</div>
                          </td>
                          <td>
                            <div class="admin-cell-primary">{{ ord.customerName }}</div>
                            <div class="admin-cell-sub">{{ ord.customerEmail }}</div>
                          </td>
                          <td>
                            <span
                              class="admin-status-pill"
                              [attr.data-status]="ord.fulfillmentStatus"
                            >
                              {{ ord.fulfillmentStatus.replaceAll('_', ' ') }}
                            </span>
                          </td>
                          <td>{{ ord.grandTotal | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </article>
          </section>

          <section class="admin-split-grid">
            <article class="admin-panel">
              <header class="admin-panel__header">
                <div>
                  <h3 class="admin-panel__title">Low Stock & Out-of-Stock Alerts</h3>
                  <p class="admin-panel__subtitle">Active products needing replenishment review</p>
                </div>
                <a
                  routerLink="/admin/analytics"
                  [queryParams]="{ tab: 'inventory' }"
                  class="admin-link"
                >
                  Inventory →
                </a>
              </header>

              @if (data.lowStockAlerts.length === 0) {
                <app-admin-empty-state
                  title="Stock levels healthy"
                  description="No non-archived products fall below the configured stock alert threshold."
                />
              } @else {
                <ul class="admin-alert-list">
                  @for (item of data.lowStockAlerts; track item.productId) {
                    <li>
                      <div>
                        <strong>{{ item.name }}</strong>
                        <span class="admin-cell-sub">SKU {{ item.sku }}</span>
                      </div>
                      <span class="admin-status-pill" [attr.data-status]="item.availability">
                        {{ item.stockCount }} units
                      </span>
                    </li>
                  }
                </ul>
              }
            </article>

            <article class="admin-panel">
              <header class="admin-panel__header">
                <div>
                  <h3 class="admin-panel__title">Customer Feedback & Moderation Signals</h3>
                  <p class="admin-panel__subtitle">Review ratings & community Q&A queue</p>
                </div>
                <a
                  routerLink="/admin/analytics"
                  [queryParams]="{ tab: 'reviews' }"
                  class="admin-link"
                >
                  Review analytics →
                </a>
              </header>

              <dl class="admin-signal-list">
                <div>
                  <dt>Average Approved Rating</dt>
                  <dd>{{ data.reviewSignals.averageRating | number: '1.1-2' }} / 5</dd>
                </div>
                <div>
                  <dt>Published Reviews</dt>
                  <dd>{{ data.reviewSignals.totalApprovedReviews }}</dd>
                </div>
                <div>
                  <dt>Pending Moderation Reviews</dt>
                  <dd>{{ data.reviewSignals.pendingModerationReviews }}</dd>
                </div>
                <div>
                  <dt>Flagged Reviews</dt>
                  <dd>{{ data.reviewSignals.flaggedReviews }}</dd>
                </div>
                <div>
                  <dt>Pending Customer Questions</dt>
                  <dd>{{ data.reviewSignals.pendingQuestions }}</dd>
                </div>
              </dl>

              <p class="admin-accounting-note">
                <strong>Accounting note:</strong> {{ data.accountingRules.grossRevenueRule }}
              </p>
            </article>
          </section>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminDashboardPage implements OnInit {
  private readonly analyticsService = inject(AdminAnalyticsService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly filter = signal<DateRangeFilterState>({
    preset: '30d',
    includeTest: true,
  });
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly summary = signal<DashboardSummaryResponse | null>(null);

  protected readonly revenueChartData = computed<readonly AdminChartDatum[]>(() =>
    (this.summary()?.revenueTrend ?? []).map((pt) => ({
      label: pt.label,
      value: pt.netRevenue,
    })),
  );

  protected readonly ordersChartData = computed<readonly AdminChartDatum[]>(() =>
    (this.summary()?.ordersTrend ?? []).map((pt) => ({
      label: pt.label,
      value: pt.count,
    })),
  );

  protected readonly orderStatusChartData = computed<readonly AdminChartDatum[]>(() =>
    (this.summary()?.ordersByStatus ?? []).map((row) => ({
      label: row.status.replaceAll('_', ' '),
      value: row.count,
    })),
  );

  protected readonly categoryChartData = computed<readonly AdminChartDatum[]>(() =>
    (this.summary()?.categorySalesDistribution ?? []).map((cat) => ({
      label: cat.name,
      value: cat.revenue,
      hint: `${cat.sharePercentage}%`,
    })),
  );

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Admin Dashboard | Aurelia Commerce',
      description: 'Executive e-commerce dashboard, revenue trends, and store alerts.',
      canonicalPath: '/admin/dashboard',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.loadSummary(false);
    }
  }

  protected onFilterChange(nextFilter: DateRangeFilterState): void {
    this.filter.set(nextFilter);
    this.loadSummary(false);
  }

  protected loadSummary(refresh = false): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.analyticsService
      .getDashboardSummary(this.filter(), refresh)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.summary.set(data);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          const msg =
            (err as { error?: { message?: string } })?.error?.message ??
            'Failed to load dashboard summary. Verify your admin permissions and try again.';
          this.errorMessage.set(msg);
        },
      });
  }
}
