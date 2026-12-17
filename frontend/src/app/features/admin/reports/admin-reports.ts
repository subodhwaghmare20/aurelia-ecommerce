import { CommonModule, KeyValuePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { HasPermissionDirective } from '../../../core/authorization/directives/has-permission.directive';
import { PlatformService } from '../../../core/services/platform.service';
import { SeoService } from '../../../core/services/seo.service';
import { AdminLayoutComponent } from '../layout/admin-layout';
import type {
  DateRangeFilterState,
  ReportResponse,
  ReportSortOrder,
  ReportType,
} from '../models/admin-analytics.models';
import { AdminAnalyticsService } from '../services/admin-analytics.service';
import { AdminDataTableComponent } from '../shared/admin-data-table';
import { AdminDateFilterComponent } from '../shared/admin-date-filter';

const REPORT_TYPES: readonly { readonly id: ReportType; readonly label: string }[] = [
  { id: 'sales', label: 'Sales Summary' },
  { id: 'orders', label: 'Orders Ledger' },
  { id: 'products', label: 'Products & Stock' },
  { id: 'customers', label: 'Customers Directory' },
  { id: 'payments', label: 'Payments & Refunds' },
];

@Component({
  selector: 'app-admin-reports-page',
  standalone: true,
  imports: [
    CommonModule,
    KeyValuePipe,
    FormsModule,
    HasPermissionDirective,
    AdminLayoutComponent,
    AdminDateFilterComponent,
    AdminDataTableComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Reports" pageTitle="Business Reports & CSV Export">
      <div class="admin-page">
        <div class="admin-report-toolbar">
          <nav class="admin-tabs" aria-label="Report types">
            @for (rt of reportTypes; track rt.id) {
              <button
                type="button"
                class="admin-tab"
                [class.is-active]="reportType() === rt.id"
                (click)="selectReportType(rt.id)"
              >
                {{ rt.label }}
              </button>
            }
          </nav>

          <button
            *appHasPermission="['reports:read', 'reports:export']"
            type="button"
            class="admin-btn admin-btn--primary"
            [disabled]="exporting() || loading()"
            (click)="exportCsv()"
          >
            {{ exporting() ? 'Generating CSV…' : 'Export CSV' }}
          </button>
        </div>

        <app-admin-date-filter
          [filter]="filter()"
          [loading]="loading()"
          (filterChange)="onFilterChange($event)"
          (refreshRequested)="loadReport()"
        />

        <section class="admin-report-filters" aria-label="Report table filters">
          @if (reportType() !== 'sales') {
            <label class="admin-field-inline">
              <span>Search</span>
              <input
                type="search"
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
                (keyup.enter)="applySecondaryFilters()"
                placeholder="Order #, SKU, email…"
              />
            </label>

            <label class="admin-field-inline">
              <span>Status</span>
              <input
                type="text"
                [ngModel]="statusFilter()"
                (ngModelChange)="statusFilter.set($event)"
                (keyup.enter)="applySecondaryFilters()"
                placeholder="e.g. delivered, captured"
              />
            </label>
          }

          @if (reportType() === 'orders' || reportType() === 'payments') {
            <label class="admin-field-inline">
              <span>Method</span>
              <select [ngModel]="methodFilter()" (ngModelChange)="onMethodChange($event)">
                <option value="">All methods</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="netbanking">Netbanking</option>
                <option value="wallet">Wallet</option>
              </select>
            </label>
          }

          @if (reportType() !== 'sales') {
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              (click)="applySecondaryFilters()"
            >
              Filter
            </button>
          }
        </section>

        @if (exportNotice(); as notice) {
          <div class="admin-alert admin-alert--info" role="status">
            <span>{{ notice }}</span>
          </div>
        }

        @if (errorMessage(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">
            <span>{{ err }}</span>
          </div>
        }

        @if (report(); as rep) {
          <section class="admin-panel">
            <header class="admin-panel__header">
              <div>
                <h2 class="admin-panel__title">{{ rep.title }}</h2>
                <p class="admin-panel__subtitle">{{ rep.description }}</p>
              </div>
              <span class="admin-panel__pill">
                CSV cap: {{ rep.exportLimits.maxExportRows | number }} rows
              </span>
            </header>

            <dl class="admin-summary-strip" aria-label="Report summary totals">
              @for (entry of rep.summaryTotals | keyvalue; track entry.key) {
                <div>
                  <dt>{{ formatSummaryKey(entry.key) }}</dt>
                  <dd>{{ entry.value }}</dd>
                </div>
              }
            </dl>

            <app-admin-data-table
              [columns]="rep.columns"
              [rows]="rep.rows"
              [pagination]="rep.pagination"
              [loading]="loading()"
              [sortable]="true"
              [sortBy]="sortBy()"
              [sortOrder]="sortOrder()"
              (sortChange)="onSortChange($event)"
              (pageChange)="onPageChange($event)"
            />
          </section>
        } @else if (loading()) {
          <div class="admin-skeleton-card"></div>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminReportsPage implements OnInit {
  private readonly analyticsService = inject(AdminAnalyticsService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly reportTypes = REPORT_TYPES;
  protected readonly reportType = signal<ReportType>('sales');
  protected readonly filter = signal<DateRangeFilterState>({ preset: '30d', includeTest: true });
  protected readonly page = signal<number>(1);
  protected readonly limit = signal<number>(20);
  protected readonly sortBy = signal<string>('bucket');
  protected readonly sortOrder = signal<ReportSortOrder>('desc');
  protected readonly search = signal<string>('');
  protected readonly statusFilter = signal<string>('');
  protected readonly methodFilter = signal<string>('');

  protected readonly loading = signal<boolean>(false);
  protected readonly exporting = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly exportNotice = signal<string | null>(null);
  protected readonly report = signal<ReportResponse | null>(null);

  private readonly defaultSorts: Readonly<Record<ReportType, string>> = {
    sales: 'bucket',
    orders: 'createdAt',
    products: 'revenue',
    customers: 'totalSpent',
    payments: 'createdAt',
  };

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Admin Reports & CSV Export | Aurelia Commerce',
      description: 'Generate sales, orders, products, customer, and payment CSV reports.',
      canonicalPath: '/admin/reports',
      robots: 'noindex, nofollow',
    });

    const initialType = this.route.snapshot.queryParamMap.get('type') as ReportType | null;
    if (initialType && REPORT_TYPES.some((rt) => rt.id === initialType)) {
      this.reportType.set(initialType);
      this.sortBy.set(this.defaultSorts[initialType]);
    }

    if (this.platformService.isBrowser) {
      this.loadReport();
    }
  }

  protected selectReportType(type: ReportType): void {
    this.reportType.set(type);
    this.page.set(1);
    this.sortBy.set(this.defaultSorts[type]);
    this.sortOrder.set('desc');
    this.search.set('');
    this.statusFilter.set('');
    this.methodFilter.set('');
    this.exportNotice.set(null);

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type },
      queryParamsHandling: 'merge',
    });

    if (this.platformService.isBrowser) {
      this.loadReport();
    }
  }

  protected onFilterChange(next: DateRangeFilterState): void {
    this.filter.set(next);
    this.page.set(1);
    this.loadReport();
  }

  protected onMethodChange(val: string): void {
    this.methodFilter.set(val);
    this.page.set(1);
    this.loadReport();
  }

  protected applySecondaryFilters(): void {
    this.page.set(1);
    this.loadReport();
  }

  protected onSortChange(event: { sortBy: string; sortOrder: ReportSortOrder }): void {
    this.sortBy.set(event.sortBy);
    this.sortOrder.set(event.sortOrder);
    this.page.set(1);
    this.loadReport();
  }

  protected onPageChange(nextPage: number): void {
    this.page.set(nextPage);
    this.loadReport();
  }

  protected loadReport(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.analyticsService
      .getReport(this.reportType(), {
        ...this.filter(),
        page: this.page(),
        limit: this.limit(),
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder(),
        status: this.statusFilter() || undefined,
        paymentMethod: this.methodFilter() || undefined,
        search: this.search() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.report.set(data);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          const msg =
            (err as { error?: { message?: string } })?.error?.message ??
            'Failed to load report data.';
          this.errorMessage.set(msg);
        },
      });
  }

  protected exportCsv(): void {
    this.exporting.set(true);
    this.errorMessage.set(null);
    this.exportNotice.set(null);

    this.analyticsService
      .downloadReportCsv(this.reportType(), {
        ...this.filter(),
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder(),
        status: this.statusFilter() || undefined,
        paymentMethod: this.methodFilter() || undefined,
        search: this.search() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.exporting.set(false);
          this.analyticsService.triggerBrowserDownload(result.blob, result.filename);
          const countText = result.rowCount !== null ? `${result.rowCount} rows` : 'report';
          this.exportNotice.set(
            result.truncated
              ? `Downloaded ${result.filename} (${countText}, capped at export limit out of ${result.totalMatched} matches).`
              : `Downloaded ${result.filename} (${countText}).`,
          );
        },
        error: (err: unknown) => {
          this.exporting.set(false);
          const msg =
            (err as { error?: { message?: string } })?.error?.message ??
            'CSV export failed. Please check permissions or narrow your filters.';
          this.errorMessage.set(msg);
        },
      });
  }

  protected formatSummaryKey(key: string): string {
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
  }
}
