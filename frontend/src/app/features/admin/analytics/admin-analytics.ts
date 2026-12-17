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
import { ActivatedRoute, Router } from '@angular/router';
import { PlatformService } from '../../../core/services/platform.service';
import { SeoService } from '../../../core/services/seo.service';
import { AdminLayoutComponent } from '../layout/admin-layout';
import type {
  CustomerAnalyticsResponse,
  DateRangeFilterState,
  InventoryAnalyticsResponse,
  OrderAnalyticsResponse,
  PaymentAnalyticsResponse,
  PerformanceMetricsSnapshot,
  ProductAnalyticsResponse,
  RevenueAnalyticsResponse,
  ReviewAnalyticsResponse,
} from '../models/admin-analytics.models';
import { AdminAnalyticsService } from '../services/admin-analytics.service';
import { AdminChartComponent, type AdminChartDatum } from '../shared/admin-chart';
import { AdminDateFilterComponent } from '../shared/admin-date-filter';
import { AdminEmptyStateComponent } from '../shared/admin-empty-state';
import { AdminStatCardComponent } from '../shared/admin-stat-card';

export type AnalyticsTab =
  | 'revenue'
  | 'orders'
  | 'products'
  | 'customers'
  | 'inventory'
  | 'payments'
  | 'reviews'
  | 'performance';

const ANALYTICS_TABS: readonly { readonly id: AnalyticsTab; readonly label: string }[] = [
  { id: 'revenue', label: 'Revenue & Finance' },
  { id: 'orders', label: 'Orders & Fulfillment' },
  { id: 'products', label: 'Products & Categories' },
  { id: 'customers', label: 'Customers & Retention' },
  { id: 'inventory', label: 'Inventory & Valuation' },
  { id: 'payments', label: 'Payments & Failures' },
  { id: 'reviews', label: 'Reviews & Q&A' },
  { id: 'performance', label: 'System & Cache' },
];

@Component({
  selector: 'app-admin-analytics-page',
  standalone: true,
  imports: [
    CommonModule,
    CurrencyPipe,
    DatePipe,
    AdminLayoutComponent,
    AdminDateFilterComponent,
    AdminStatCardComponent,
    AdminChartComponent,
    AdminEmptyStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Analytics" pageTitle="Deep Commerce Analytics">
      <div class="admin-page">
        <nav class="admin-tabs" aria-label="Analytics domains">
          @for (tab of tabs; track tab.id) {
            <button
              type="button"
              class="admin-tab"
              [class.is-active]="activeTab() === tab.id"
              (click)="selectTab(tab.id)"
            >
              {{ tab.label }}
            </button>
          }
        </nav>

        @if (activeTab() !== 'performance') {
          <app-admin-date-filter
            [filter]="filter()"
            [loading]="loading()"
            [showGranularity]="activeTab() !== 'inventory'"
            (filterChange)="onFilterChange($event)"
            (refreshRequested)="loadActiveTab(true)"
          />
        }

        @if (errorMessage(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">
            <span>{{ err }}</span>
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              (click)="loadActiveTab(true)"
            >
              Retry
            </button>
          </div>
        }

        @if (loading()) {
          <div class="admin-skeleton-grid">
            @for (i of [1, 2, 3, 4]; track i) {
              <div class="admin-skeleton-card"></div>
            }
          </div>
        } @else {
          @switch (activeTab()) {
            @case ('revenue') {
              @if (revenueData(); as rev) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card
                    label="Gross Revenue"
                    format="currency"
                    [metric]="rev.summary.grossRevenue"
                  />
                  <app-admin-stat-card
                    label="Refunds"
                    format="currency"
                    [metric]="rev.summary.refundedAmount"
                    [invertTrend]="true"
                    tone="warning"
                  />
                  <app-admin-stat-card
                    label="Net Revenue"
                    format="currency"
                    [metric]="rev.summary.netRevenue"
                    tone="accent"
                  />
                  <app-admin-stat-card
                    label="Discounts Given"
                    format="currency"
                    [value]="rev.summary.discountImpactTotal"
                    [subtitle]="
                      'Items ' +
                      rev.summary.itemDiscountsTotal +
                      ' · Coupons ' +
                      rev.summary.couponDiscountsTotal
                    "
                  />
                  <app-admin-stat-card
                    label="Shipping Collected"
                    format="currency"
                    [value]="rev.summary.shippingCollectedTotal"
                  />
                  <app-admin-stat-card
                    label="Tax Collected"
                    format="currency"
                    [value]="rev.summary.taxCollectedTotal"
                  />
                </section>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Net Revenue Timeline"
                    chartType="line"
                    valueFormat="currency"
                    [data]="revTimelineChart()"
                  />
                  <app-admin-chart
                    title="Revenue by Payment Method"
                    chartType="horizontal-bar"
                    valueFormat="currency"
                    [data]="revMethodChart()"
                  />
                  <app-admin-chart
                    title="Revenue by Category"
                    chartType="horizontal-bar"
                    valueFormat="currency"
                    [data]="revCategoryChart()"
                  />
                  <app-admin-chart
                    title="Revenue by Brand"
                    chartType="horizontal-bar"
                    valueFormat="currency"
                    [data]="revBrandChart()"
                  />
                </section>
              }
            }

            @case ('orders') {
              @if (orderData(); as ord) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card label="Total Orders" [metric]="ord.summary.totalOrders" />
                  <app-admin-stat-card
                    label="Completed Orders"
                    [metric]="ord.summary.completedOrders"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Cancelled Orders"
                    [metric]="ord.summary.cancelledOrders"
                    [invertTrend]="true"
                    tone="danger"
                  />
                  <app-admin-stat-card
                    label="Average Order Value"
                    format="currency"
                    [metric]="ord.summary.averageOrderValue"
                  />
                  <app-admin-stat-card
                    label="Cancellation Rate"
                    format="percent"
                    [value]="ord.summary.cancellationRatePercentage"
                    tone="warning"
                  />
                  <app-admin-stat-card
                    label="Delivery Completion"
                    format="percent"
                    [value]="ord.summary.deliveryCompletionRatePercentage"
                    tone="success"
                  />
                </section>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Orders Over Time"
                    chartType="bar"
                    [data]="orderTimelineChart()"
                  />
                  <app-admin-chart
                    title="Status Distribution"
                    chartType="donut"
                    [data]="orderStatusChart()"
                  />
                </section>

                <article class="admin-panel">
                  <header class="admin-panel__header">
                    <h3 class="admin-panel__title">Shipping Method Breakdown</h3>
                    @if (ord.summary.avgFulfillmentHours !== null) {
                      <span class="admin-panel__pill">
                        Avg delivery time: {{ ord.summary.avgFulfillmentHours }} hrs
                      </span>
                    }
                  </header>
                  <div class="admin-table-scroll">
                    <table class="admin-table">
                      <thead>
                        <tr>
                          <th>Shipping Method</th>
                          <th>Orders</th>
                          <th>Shipping Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (ship of ord.shippingMethodBreakdown; track ship.method) {
                          <tr>
                            <td>{{ ship.method }}</td>
                            <td>{{ ship.count }}</td>
                            <td>
                              {{ ship.shippingRevenue | currency: 'INR' : 'symbol' : '1.0-2' }}
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </article>
              }
            }

            @case ('products') {
              @if (productData(); as prod) {
                <div class="admin-alert admin-alert--info" role="note">
                  <strong>Product view telemetry note:</strong> {{ prod.viewTracking.reason }}
                </div>

                <section class="admin-split-grid">
                  <article class="admin-panel">
                    <header class="admin-panel__header">
                      <h3 class="admin-panel__title">Top Products by Revenue</h3>
                    </header>
                    @if (prod.topByRevenue.length === 0) {
                      <app-admin-empty-state title="No product revenue in selected window" />
                    } @else {
                      <div class="admin-table-scroll">
                        <table class="admin-table">
                          <thead>
                            <tr>
                              <th>Product</th>
                              <th>Units</th>
                              <th>Revenue</th>
                              <th>Avg Price</th>
                            </tr>
                          </thead>
                          <tbody>
                            @for (item of prod.topByRevenue; track item.productId) {
                              <tr>
                                <td>
                                  {{ item.name }} <span class="admin-cell-sub">{{ item.sku }}</span>
                                </td>
                                <td>{{ item.unitsSold }}</td>
                                <td>{{ item.revenue | currency: 'INR' : 'symbol' : '1.0-0' }}</td>
                                <td>
                                  {{
                                    item.averageSellingPrice | currency: 'INR' : 'symbol' : '1.0-0'
                                  }}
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
                      <h3 class="admin-panel__title">Slow-Moving Catalog SKUs</h3>
                    </header>
                    <div class="admin-table-scroll">
                      <table class="admin-table">
                        <thead>
                          <tr>
                            <th>Product</th>
                            <th>Units Sold</th>
                            <th>On Hand</th>
                            <th>Selling Price</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (item of prod.slowMovingProducts; track item.productId) {
                            <tr>
                              <td>{{ item.name }}</td>
                              <td>{{ item.unitsSold }}</td>
                              <td>{{ item.stockCount }}</td>
                              <td>
                                {{
                                  item.averageSellingPrice | currency: 'INR' : 'symbol' : '1.0-0'
                                }}
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </article>
                </section>
              }
            }

            @case ('customers') {
              @if (customerData(); as cust) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card
                    label="Total Customers"
                    [value]="cust.summary.totalCustomers"
                  />
                  <app-admin-stat-card
                    label="Active Accounts"
                    [value]="cust.summary.activeCustomers"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Verified Email"
                    [value]="cust.summary.verifiedCustomers"
                  />
                  <app-admin-stat-card
                    label="New Registrations"
                    [metric]="cust.summary.newRegistrations"
                  />
                  <app-admin-stat-card
                    label="Returning Customers"
                    [value]="cust.summary.returningCustomers"
                    subtitle=">= 2 qualifying orders"
                  />
                  <app-admin-stat-card
                    label="Wishlist Items"
                    [value]="cust.engagementSignals.totalWishlistItems"
                    [subtitle]="cust.engagementSignals.customersWithWishlist + ' active wishlists'"
                  />
                </section>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Customer Acquisition Timeline"
                    chartType="bar"
                    [data]="customerAcqChart()"
                  />
                  <app-admin-chart
                    title="Buyer Repeat Split"
                    chartType="donut"
                    [data]="customerSplitChart()"
                  />
                </section>

                <article class="admin-panel">
                  <header class="admin-panel__header">
                    <h3 class="admin-panel__title">Top Spending Customers (Selected Period)</h3>
                  </header>
                  @if (cust.topCustomers.length === 0) {
                    <app-admin-empty-state title="No paid customer orders in this period" />
                  } @else {
                    <div class="admin-table-scroll">
                      <table class="admin-table">
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Email</th>
                            <th>Orders</th>
                            <th>Spend</th>
                            <th>Last Order</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (c of cust.topCustomers; track c.customerId) {
                            <tr>
                              <td>{{ c.name }}</td>
                              <td>{{ c.email }}</td>
                              <td>{{ c.orderCount }}</td>
                              <td>{{ c.totalSpent | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                              <td>
                                {{ c.lastOrderAt ? (c.lastOrderAt | date: 'mediumDate') : '—' }}
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </article>
              }
            }

            @case ('inventory') {
              @if (inventoryData(); as inv) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card
                    label="Tracked Products"
                    [value]="inv.summary.totalTrackedProducts"
                  />
                  <app-admin-stat-card
                    label="Total Stock Units"
                    [value]="inv.summary.totalStockUnits"
                  />
                  <app-admin-stat-card
                    label="Low Stock SKUs"
                    [value]="inv.summary.lowStockCount"
                    [subtitle]="'<= ' + inv.lowStockThreshold + ' units'"
                    tone="warning"
                  />
                  <app-admin-stat-card
                    label="Out-of-Stock SKUs"
                    [value]="inv.summary.outOfStockCount"
                    tone="danger"
                  />
                  <app-admin-stat-card
                    label="Retail Stock Value"
                    format="currency"
                    [value]="inv.valuation.totalSellingValue"
                    tone="accent"
                  />
                  @if (inv.valuation.totalCostValue !== null) {
                    <app-admin-stat-card
                      label="Cost Valuation"
                      format="currency"
                      [value]="inv.valuation.totalCostValue"
                    />
                  }
                </section>

                <div class="admin-alert admin-alert--info" role="note">
                  <strong>Inventory valuation methodology:</strong>
                  {{ inv.valuation.valuationNote }}
                </div>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Stock Units by Category"
                    chartType="horizontal-bar"
                    [data]="inventoryCatChart()"
                  />
                  <app-admin-chart
                    title="Availability Breakdown"
                    chartType="donut"
                    [data]="inventoryAvailChart()"
                  />
                </section>
              }
            }

            @case ('payments') {
              @if (paymentData(); as pay) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card
                    label="Payment Attempts"
                    [value]="pay.summary.totalAttempts"
                  />
                  <app-admin-stat-card
                    label="Captured Payments"
                    [value]="pay.summary.capturedCount"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Success Rate"
                    format="percent"
                    [value]="pay.summary.successRatePercentage"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Failure Rate"
                    format="percent"
                    [value]="pay.summary.failureRatePercentage"
                    tone="danger"
                  />
                  <app-admin-stat-card
                    label="Net Captured"
                    format="currency"
                    [value]="pay.summary.netCapturedAmount"
                    tone="accent"
                  />
                  <app-admin-stat-card
                    label="Refunded"
                    format="currency"
                    [value]="pay.summary.refundedAmount"
                    tone="warning"
                  />
                </section>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Payment Status Distribution"
                    chartType="donut"
                    [data]="paymentStatusChart()"
                  />
                  <app-admin-chart
                    title="Captured Amount Timeline"
                    chartType="bar"
                    valueFormat="currency"
                    [data]="paymentTimelineChart()"
                  />
                </section>

                @if (pay.failureReasons.length > 0) {
                  <article class="admin-panel">
                    <header class="admin-panel__header">
                      <h3 class="admin-panel__title">Top Failure Reasons</h3>
                    </header>
                    <div class="admin-table-scroll">
                      <table class="admin-table">
                        <thead>
                          <tr>
                            <th>Code</th>
                            <th>Reason</th>
                            <th>Count</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (f of pay.failureReasons; track f.code + f.reason) {
                            <tr>
                              <td>
                                <code>{{ f.code }}</code>
                              </td>
                              <td>{{ f.reason }}</td>
                              <td>{{ f.count }}</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </article>
                }
              }
            }

            @case ('reviews') {
              @if (reviewData(); as revw) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card label="Total Reviews" [value]="revw.summary.totalReviews" />
                  <app-admin-stat-card
                    label="Reviews in Window"
                    [metric]="revw.summary.reviewsInRange"
                  />
                  <app-admin-stat-card
                    label="Verified Purchase Share"
                    format="percent"
                    [value]="revw.summary.verifiedPurchasePercentage"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Pending Reviews"
                    [value]="revw.summary.pendingModerationCount"
                    tone="warning"
                  />
                  <app-admin-stat-card
                    label="Flagged Reviews"
                    [value]="revw.summary.flaggedReviewsCount"
                    tone="danger"
                  />
                  <app-admin-stat-card
                    label="Pending Q&A"
                    [value]="revw.summary.pendingQuestionsCount"
                  />
                </section>

                <section class="admin-charts-grid">
                  <app-admin-chart
                    title="Star Rating Distribution (Approved)"
                    chartType="horizontal-bar"
                    [data]="ratingDistChart()"
                  />
                  <app-admin-chart
                    title="Moderation Status Mix"
                    chartType="donut"
                    [data]="reviewStatusChart()"
                  />
                </section>
              }
            }

            @case ('performance') {
              @if (performanceData(); as perf) {
                <section class="admin-kpi-grid">
                  <app-admin-stat-card label="API Requests" [value]="perf.totalRequests" />
                  <app-admin-stat-card
                    label="Cache Hit Rate"
                    format="percent"
                    [value]="perf.cache.hitRatePercent"
                    tone="success"
                  />
                  <app-admin-stat-card
                    label="Cached Catalog Keys"
                    [value]="perf.cache.entryCount"
                  />
                  <app-admin-stat-card label="Heap Memory (MB)" [value]="perf.heapUsedMb" />
                  <app-admin-stat-card
                    label="5xx Error Rate"
                    format="percent"
                    [value]="perf.errorRatePercent"
                    [tone]="perf.totalServerErrors > 0 ? 'danger' : 'success'"
                  />
                </section>

                <article class="admin-panel" style="margin-bottom: 1rem">
                  <header class="admin-panel__header">
                    <h3 class="admin-panel__title">Public Catalog & Sitemap Cache</h3>
                    <button
                      type="button"
                      class="admin-btn admin-btn--secondary"
                      [disabled]="loading()"
                      (click)="invalidatePublicCache()"
                    >
                      Invalidate Public Cache
                    </button>
                  </header>
                  <p style="margin: 0; font-size: 0.9rem">
                    TTL: {{ perf.cache.ttlMs }}ms · Hits: {{ perf.cache.hits }} · Misses:
                    {{ perf.cache.misses }} · Invalidations: {{ perf.cache.invalidations }} ·
                    Evictions:
                    {{ perf.cache.evictions }}
                  </p>
                </article>

                @if (perf.webVitals.length > 0) {
                  <article class="admin-panel" style="margin-bottom: 1rem">
                    <header class="admin-panel__header">
                      <h3 class="admin-panel__title">
                        Recorded Core Web Vitals (Anonymous Field Samples)
                      </h3>
                    </header>
                    <div class="admin-table-scroll">
                      <table class="admin-table">
                        <thead>
                          <tr>
                            <th>Metric</th>
                            <th>Samples</th>
                            <th>Avg</th>
                            <th>p75</th>
                            <th>Good Ratio</th>
                          </tr>
                        </thead>
                        <tbody>
                          @for (v of perf.webVitals; track v.metric) {
                            <tr>
                              <td>{{ v.metric }}</td>
                              <td>{{ v.count }}</td>
                              <td>{{ v.avg }}</td>
                              <td>{{ v.p75 }}</td>
                              <td>{{ v.goodRatioPercent }}%</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </article>
                }

                <article class="admin-panel">
                  <header class="admin-panel__header">
                    <h3 class="admin-panel__title">Endpoint Latency Summary (ms)</h3>
                  </header>
                  <div class="admin-table-scroll">
                    <table class="admin-table">
                      <thead>
                        <tr>
                          <th>Route Group</th>
                          <th>Requests</th>
                          <th>Avg (ms)</th>
                          <th>p95 (ms)</th>
                          <th>Max (ms)</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (r of perf.routeMetrics; track r.routeGroup) {
                          <tr>
                            <td>
                              <code>{{ r.routeGroup }}</code>
                            </td>
                            <td>{{ r.count }}</td>
                            <td>{{ r.avgDurationMs }}</td>
                            <td>{{ r.p95DurationMs }}</td>
                            <td>{{ r.maxDurationMs }}</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </article>
              }
            }
          }
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminAnalyticsPage implements OnInit {
  private readonly analyticsService = inject(AdminAnalyticsService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly tabs = ANALYTICS_TABS;
  protected readonly activeTab = signal<AnalyticsTab>('revenue');
  protected readonly filter = signal<DateRangeFilterState>({ preset: '30d', includeTest: true });
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly revenueData = signal<RevenueAnalyticsResponse | null>(null);
  protected readonly orderData = signal<OrderAnalyticsResponse | null>(null);
  protected readonly productData = signal<ProductAnalyticsResponse | null>(null);
  protected readonly customerData = signal<CustomerAnalyticsResponse | null>(null);
  protected readonly inventoryData = signal<InventoryAnalyticsResponse | null>(null);
  protected readonly paymentData = signal<PaymentAnalyticsResponse | null>(null);
  protected readonly reviewData = signal<ReviewAnalyticsResponse | null>(null);
  protected readonly performanceData = signal<PerformanceMetricsSnapshot | null>(null);

  protected readonly revTimelineChart = computed<readonly AdminChartDatum[]>(() =>
    (this.revenueData()?.timeline ?? []).map((p) => ({ label: p.label, value: p.netRevenue })),
  );
  protected readonly revMethodChart = computed<readonly AdminChartDatum[]>(() =>
    (this.revenueData()?.paymentMethodRevenue ?? []).map((m) => ({
      label: m.method.toUpperCase(),
      value: m.netRevenue,
      hint: `${m.sharePercentage}%`,
    })),
  );
  protected readonly revCategoryChart = computed<readonly AdminChartDatum[]>(() =>
    (this.revenueData()?.categoryBreakdown ?? []).map((c) => ({
      label: c.name,
      value: c.revenue,
      hint: `${c.sharePercentage}%`,
    })),
  );
  protected readonly revBrandChart = computed<readonly AdminChartDatum[]>(() =>
    (this.revenueData()?.brandBreakdown ?? []).map((b) => ({
      label: b.name,
      value: b.revenue,
      hint: `${b.sharePercentage}%`,
    })),
  );

  protected readonly orderTimelineChart = computed<readonly AdminChartDatum[]>(() =>
    (this.orderData()?.timeline ?? []).map((p) => ({ label: p.label, value: p.totalOrders })),
  );
  protected readonly orderStatusChart = computed<readonly AdminChartDatum[]>(() =>
    (this.orderData()?.statusBreakdown ?? []).map((s) => ({
      label: s.status.replaceAll('_', ' '),
      value: s.count,
    })),
  );

  protected readonly customerAcqChart = computed<readonly AdminChartDatum[]>(() =>
    (this.customerData()?.acquisitionTimeline ?? []).map((p) => ({
      label: p.label,
      value: p.count,
    })),
  );
  protected readonly customerSplitChart = computed<readonly AdminChartDatum[]>(() => {
    const s = this.customerData()?.summary;
    if (!s) {
      return [];
    }
    return [
      { label: 'Returning (>=2 orders)', value: s.returningCustomers },
      { label: 'Single Order', value: s.singleOrderCustomers },
    ];
  });

  protected readonly inventoryCatChart = computed<readonly AdminChartDatum[]>(() =>
    (this.inventoryData()?.categoryStockDistribution ?? []).map((c) => ({
      label: c.categoryName,
      value: c.totalUnits,
      hint: `${c.productCount} SKUs`,
    })),
  );
  protected readonly inventoryAvailChart = computed<readonly AdminChartDatum[]>(() =>
    (this.inventoryData()?.availabilityBreakdown ?? []).map((a) => ({
      label: a.availability.replaceAll('_', ' '),
      value: a.count,
    })),
  );

  protected readonly paymentStatusChart = computed<readonly AdminChartDatum[]>(() =>
    (this.paymentData()?.statusBreakdown ?? []).map((s) => ({
      label: s.status.replaceAll('_', ' '),
      value: s.count,
    })),
  );
  protected readonly paymentTimelineChart = computed<readonly AdminChartDatum[]>(() =>
    (this.paymentData()?.timeline ?? []).map((p) => ({
      label: p.label,
      value: p.capturedAmount,
    })),
  );

  protected readonly ratingDistChart = computed<readonly AdminChartDatum[]>(() =>
    (this.reviewData()?.ratingDistribution ?? []).map((r) => ({
      label: `${r.rating} ★`,
      value: r.count,
      hint: `${r.sharePercentage}%`,
    })),
  );
  protected readonly reviewStatusChart = computed<readonly AdminChartDatum[]>(() =>
    (this.reviewData()?.statusBreakdown ?? []).map((s) => ({
      label: s.status,
      value: s.count,
    })),
  );

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Admin Analytics | Aurelia Commerce',
      description:
        'Revenue, orders, products, customers, inventory, payments, and review analytics.',
      canonicalPath: '/admin/analytics',
      robots: 'noindex, nofollow',
    });

    const initialTab = this.route.snapshot.queryParamMap.get('tab') as AnalyticsTab | null;
    if (initialTab && ANALYTICS_TABS.some((t) => t.id === initialTab)) {
      this.activeTab.set(initialTab);
    }

    if (this.platformService.isBrowser) {
      this.loadActiveTab(false);
    }
  }

  protected selectTab(tab: AnalyticsTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
    });
    if (this.platformService.isBrowser) {
      this.loadActiveTab(false);
    }
  }

  protected onFilterChange(nextFilter: DateRangeFilterState): void {
    this.filter.set(nextFilter);
    this.loadActiveTab(false);
  }

  protected invalidatePublicCache(): void {
    this.loading.set(true);
    this.analyticsService
      .invalidatePublicCache()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadActiveTab(true),
        error: () => this.loading.set(false),
      });
  }

  protected loadActiveTab(refresh = false): void {
    const f = this.filter();
    const tab = this.activeTab();
    this.loading.set(true);
    this.errorMessage.set(null);

    const handleError = (err: unknown) => {
      this.loading.set(false);
      const msg =
        (err as { error?: { message?: string } })?.error?.message ??
        `Failed to load ${tab} analytics.`;
      this.errorMessage.set(msg);
    };

    switch (tab) {
      case 'revenue':
        this.analyticsService
          .getRevenueAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.revenueData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'orders':
        this.analyticsService
          .getOrderAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.orderData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'products':
        this.analyticsService
          .getProductAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.productData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'customers':
        this.analyticsService
          .getCustomerAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.customerData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'inventory':
        this.analyticsService
          .getInventoryAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.inventoryData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'payments':
        this.analyticsService
          .getPaymentAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.paymentData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'reviews':
        this.analyticsService
          .getReviewAnalytics(f, refresh)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.reviewData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
      case 'performance':
        this.analyticsService
          .getPerformanceMetrics()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (d) => {
              this.performanceData.set(d);
              this.loading.set(false);
            },
            error: handleError,
          });
        break;
    }
  }
}
