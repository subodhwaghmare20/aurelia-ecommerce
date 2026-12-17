import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import { PricingService } from '../../../../promotions/services/pricing.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminPromotionCampaignDto, PaginationMeta } from '../../models/admin-promotion.model';
import { AdminPromotionService } from '../../services/admin-promotion.service';

@Component({
  selector: 'app-admin-promotion-list',
  standalone: true,
  imports: [AdminLayoutComponent, FormsModule, RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Promotions" pageTitle="Promotional Campaigns">
      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search campaigns..."
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="load(1)"
          />
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); load(1)"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="expired">Expired</option>
            <option value="archived">Archived</option>
          </select>
          <button type="button" class="admin-btn admin-btn--secondary" (click)="load(1)">
            Filter
          </button>
        </div>

        <div class="admin-toolbar__actions">
          <a routerLink="/admin/promotions/analytics" class="admin-btn admin-btn--secondary"
            >Analytics</a
          >
          <a routerLink="/admin/coupons" class="admin-btn admin-btn--secondary">Coupons</a>
          <a routerLink="/admin/promotions/create" class="admin-btn">+ Create Campaign</a>
        </div>
      </div>

      @if (errorMessage(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (loading()) {
        <div class="admin-card">Loading campaigns...</div>
      } @else if (campaigns().length === 0) {
        <div class="admin-card">
          <p>No promotional campaigns found.</p>
          <a routerLink="/admin/promotions/create" class="admin-btn">Create Campaign</a>
        </div>
      } @else {
        <div class="admin-card admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Type</th>
                <th>Offer Rule</th>
                <th>Priority</th>
                <th>Usage</th>
                <th>Schedule</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (p of campaigns(); track p.id) {
                <tr>
                  <td>
                    <strong>{{ p.name }}</strong>
                    @if (p.displayConfig.highlightOnHomepage) {
                      <span class="admin-badge admin-badge--info" style="margin-left: 0.35rem"
                        >Homepage</span
                      >
                    }
                  </td>
                  <td>{{ p.promotionType }}</td>
                  <td>
                    @if (p.discountMode === 'buy_x_get_y') {
                      Buy {{ p.buyQuantity }} Get {{ p.getQuantity }} ({{ p.getDiscountPercent }}%
                      off)
                    } @else if (p.discountMode === 'free_shipping') {
                      Free Shipping
                    } @else if (p.discountMode === 'percentage') {
                      {{ p.discountValue }}% off
                    } @else {
                      {{ pricing.formatInr(p.discountValue) }} off
                    }
                  </td>
                  <td>{{ p.priority }}</td>
                  <td>
                    {{ p.currentUsageCount }} /
                    {{ p.totalUsageLimit !== null ? p.totalUsageLimit : '∞' }}
                  </td>
                  <td>
                    <small
                      >{{ p.startsAt | date: 'mediumDate' }} →
                      {{ p.expiresAt | date: 'mediumDate' }}</small
                    >
                  </td>
                  <td>
                    <span
                      class="admin-badge"
                      [class.admin-badge--success]="p.effectiveStatus === 'active'"
                    >
                      {{ p.effectiveStatus }}
                    </span>
                  </td>
                  <td>
                    <div class="admin-row-actions">
                      <a [routerLink]="['/admin/promotions', p.id, 'edit']" class="admin-link-btn"
                        >Edit</a
                      >
                      @if (p.status === 'active') {
                        <button
                          type="button"
                          class="admin-link-btn"
                          (click)="setStatus(p, 'paused')"
                        >
                          Pause
                        </button>
                      } @else if (p.status === 'paused') {
                        <button
                          type="button"
                          class="admin-link-btn"
                          (click)="setStatus(p, 'active')"
                        >
                          Activate
                        </button>
                      }
                      @if (p.status !== 'archived') {
                        <button
                          type="button"
                          class="admin-link-btn admin-link-btn--danger"
                          (click)="archive(p)"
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
      }
    </app-admin-layout>
  `,
})
export class AdminPromotionListComponent implements OnInit {
  private readonly service = inject(AdminPromotionService);
  private readonly platformService = inject(PlatformService);
  protected readonly pricing = inject(PricingService);

  protected readonly campaigns = signal<readonly AdminPromotionCampaignDto[]>([]);
  protected readonly pagination = signal<PaginationMeta | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly search = signal<string>('');
  protected readonly statusFilter = signal<string>('');

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.load(1);
    }
  }

  public load(page = 1): void {
    this.loading.set(true);
    this.service
      .listCampaigns({
        search: this.search().trim() || undefined,
        status: this.statusFilter() || undefined,
        page,
        limit: 20,
      })
      .subscribe({
        next: (data) => {
          this.campaigns.set(data.promotions);
          this.pagination.set(data.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message ?? 'Failed to load campaigns.');
        },
      });
  }

  protected setStatus(p: AdminPromotionCampaignDto, status: 'active' | 'paused'): void {
    this.service.updateCampaignStatus(p.id, status).subscribe({
      next: () => this.load(this.pagination()?.page ?? 1),
      error: (err) => this.errorMessage.set(err?.error?.message ?? 'Failed to update status.'),
    });
  }

  protected archive(p: AdminPromotionCampaignDto): void {
    this.service.archiveCampaign(p.id).subscribe({
      next: () => this.load(this.pagination()?.page ?? 1),
      error: (err) => this.errorMessage.set(err?.error?.message ?? 'Failed to archive campaign.'),
    });
  }
}
