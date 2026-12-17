import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import { PricingService } from '../../../../promotions/services/pricing.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type {
  AdminCouponDto,
  AdminCouponRedemptionDto,
  PaginationMeta,
} from '../../models/admin-promotion.model';
import { AdminCouponService } from '../../services/admin-coupon.service';

@Component({
  selector: 'app-admin-coupon-list',
  standalone: true,
  imports: [AdminLayoutComponent, FormsModule, RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Promotions" pageTitle="Coupons & Promo Codes">
      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search code or name..."
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="load(1)"
            aria-label="Search coupons"
          />

          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); load(1)"
            aria-label="Filter by status"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="expired">Expired</option>
            <option value="archived">Archived</option>
          </select>

          <select
            class="admin-select"
            [ngModel]="typeFilter()"
            (ngModelChange)="typeFilter.set($event); load(1)"
            aria-label="Filter by discount type"
          >
            <option value="">All Discount Types</option>
            <option value="percentage">Percentage</option>
            <option value="fixed_amount">Fixed Amount</option>
            <option value="free_shipping">Free Shipping</option>
          </select>

          <select
            class="admin-select"
            [ngModel]="sortBy()"
            (ngModelChange)="sortBy.set($event); load(1)"
            aria-label="Sort coupons"
          >
            <option value="newest">Newest First</option>
            <option value="code_asc">Code A–Z</option>
            <option value="usage_desc">Highest Usage</option>
            <option value="expiry_asc">Expiring Soon</option>
          </select>

          <button type="button" class="admin-btn admin-btn--secondary" (click)="load(1)">
            Filter
          </button>
        </div>

        <div class="admin-toolbar__actions">
          <a routerLink="/admin/promotions" class="admin-btn admin-btn--secondary">Campaigns</a>
          <a routerLink="/admin/coupons/create" class="admin-btn">+ Create Coupon</a>
        </div>
      </div>

      @if (errorMessage(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (loading()) {
        <div class="admin-card">Loading coupons...</div>
      } @else if (coupons().length === 0) {
        <div class="admin-card">
          <p>No coupons matched your current filters.</p>
          <a routerLink="/admin/coupons/create" class="admin-btn">Create First Coupon</a>
        </div>
      } @else {
        <div class="admin-card admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Type / Value</th>
                <th>Min Order</th>
                <th>Usage</th>
                <th>Validity</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (c of coupons(); track c.id) {
                <tr>
                  <td>
                    <strong>{{ c.code }}</strong>
                    @if (c.isStackable) {
                      <span class="admin-badge admin-badge--info" style="margin-left: 0.35rem"
                        >Stackable</span
                      >
                    }
                  </td>
                  <td>{{ c.name }}</td>
                  <td>
                    @if (c.discountType === 'percentage') {
                      {{ c.discountValue }}%
                      @if (c.maxDiscount) {
                        <small>(max {{ pricing.formatInr(c.maxDiscount) }})</small>
                      }
                    } @else if (c.discountType === 'fixed_amount') {
                      {{ pricing.formatInr(c.discountValue) }}
                    } @else {
                      Free Shipping
                    }
                  </td>
                  <td>{{ c.minCartAmount > 0 ? pricing.formatInr(c.minCartAmount) : 'None' }}</td>
                  <td>
                    {{ c.currentUsageCount }} /
                    {{ c.totalUsageLimit !== null ? c.totalUsageLimit : '∞' }}
                  </td>
                  <td>
                    <small
                      >{{ c.startsAt | date: 'mediumDate' }} →
                      {{ c.expiresAt | date: 'mediumDate' }}</small
                    >
                  </td>
                  <td>
                    <span
                      class="admin-badge"
                      [class.admin-badge--success]="c.effectiveStatus === 'active'"
                      [class.admin-badge--warning]="c.effectiveStatus === 'paused'"
                      [class.admin-badge--danger]="c.effectiveStatus === 'expired'"
                    >
                      {{ c.effectiveStatus }}
                    </span>
                  </td>
                  <td>
                    <div class="admin-row-actions">
                      <a [routerLink]="['/admin/coupons', c.id, 'edit']" class="admin-link-btn"
                        >Edit</a
                      >
                      <button type="button" class="admin-link-btn" (click)="openRedemptions(c)">
                        Redemptions
                      </button>
                      @if (c.status === 'active') {
                        <button
                          type="button"
                          class="admin-link-btn"
                          (click)="togglePause(c, 'paused')"
                        >
                          Pause
                        </button>
                      } @else if (c.status === 'paused') {
                        <button
                          type="button"
                          class="admin-link-btn"
                          (click)="togglePause(c, 'active')"
                        >
                          Resume
                        </button>
                      }
                      @if (c.status !== 'archived') {
                        <button
                          type="button"
                          class="admin-link-btn admin-link-btn--danger"
                          (click)="archive(c)"
                        >
                          Archive
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (pagination(); as pg) {
          <div class="admin-pagination">
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              [disabled]="!pg.hasPrevPage"
              (click)="load(pg.page - 1)"
            >
              Previous
            </button>
            <span>Page {{ pg.page }} of {{ pg.totalPages }} ({{ pg.totalItems }} coupons)</span>
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              [disabled]="!pg.hasNextPage"
              (click)="load(pg.page + 1)"
            >
              Next
            </button>
          </div>
        }
      }

      @if (selectedCouponForRedemptions(); as selected) {
        <section class="admin-card" style="margin-top: 1.25rem" aria-label="Coupon redemption log">
          <div
            style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem"
          >
            <h3 style="margin: 0">Redemptions for {{ selected.code }}</h3>
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              (click)="selectedCouponForRedemptions.set(null)"
            >
              Close
            </button>
          </div>

          @if (loadingRedemptions()) {
            <p>Loading redemptions...</p>
          } @else if (redemptions().length === 0) {
            <p>No redemptions recorded yet for this coupon.</p>
          } @else {
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Customer ID</th>
                    <th>Discount</th>
                    <th>Shipping Discount</th>
                    <th>Status</th>
                    <th>Reserved</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of redemptions(); track r.id) {
                    <tr>
                      <td>{{ r.orderNumber || 'Pending Checkout' }}</td>
                      <td>
                        <code>{{ r.customerId }}</code>
                      </td>
                      <td>{{ pricing.formatInr(r.discountAmount) }}</td>
                      <td>{{ pricing.formatInr(r.shippingDiscount) }}</td>
                      <td>
                        <span class="admin-badge">{{ r.status }}</span>
                      </td>
                      <td>{{ r.reservedAt | date: 'short' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </app-admin-layout>
  `,
})
export class AdminCouponListComponent implements OnInit {
  private readonly service = inject(AdminCouponService);
  private readonly platformService = inject(PlatformService);
  protected readonly pricing = inject(PricingService);

  protected readonly coupons = signal<readonly AdminCouponDto[]>([]);
  protected readonly pagination = signal<PaginationMeta | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly search = signal<string>('');
  protected readonly statusFilter = signal<string>('');
  protected readonly typeFilter = signal<string>('');
  protected readonly sortBy = signal<string>('newest');

  protected readonly selectedCouponForRedemptions = signal<AdminCouponDto | null>(null);
  protected readonly redemptions = signal<readonly AdminCouponRedemptionDto[]>([]);
  protected readonly loadingRedemptions = signal<boolean>(false);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.load(1);
    }
  }

  public load(page = 1): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.service
      .listCoupons({
        search: this.search().trim() || undefined,
        status: this.statusFilter() || undefined,
        discountType: this.typeFilter() || undefined,
        sort: this.sortBy(),
        page,
        limit: 20,
      })
      .subscribe({
        next: (data) => {
          this.coupons.set(data.coupons);
          this.pagination.set(data.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to load coupons.');
        },
      });
  }

  protected togglePause(c: AdminCouponDto, nextStatus: 'active' | 'paused'): void {
    this.service.updateCouponStatus(c.id, nextStatus).subscribe({
      next: () => this.load(this.pagination()?.page ?? 1),
      error: (err) =>
        this.errorMessage.set(err?.error?.message ?? 'Failed to update coupon status.'),
    });
  }

  protected archive(c: AdminCouponDto): void {
    this.service.archiveCoupon(c.id).subscribe({
      next: () => this.load(this.pagination()?.page ?? 1),
      error: (err) => this.errorMessage.set(err?.error?.message ?? 'Failed to archive coupon.'),
    });
  }

  protected openRedemptions(c: AdminCouponDto): void {
    this.selectedCouponForRedemptions.set(c);
    this.loadingRedemptions.set(true);
    this.service.listRedemptions(c.id).subscribe({
      next: (res) => {
        this.redemptions.set(res.redemptions);
        this.loadingRedemptions.set(false);
      },
      error: () => {
        this.loadingRedemptions.set(false);
      },
    });
  }
}
