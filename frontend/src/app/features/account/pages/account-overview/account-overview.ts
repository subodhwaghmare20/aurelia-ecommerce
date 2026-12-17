import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../components/account-shell/account-shell';
import { AccountStatCard } from '../../components/account-stat-card/account-stat-card';
import { RecentlyViewedSection } from '../../../recently-viewed/components/recently-viewed-section/recently-viewed-section';
import type { AccountSummary } from '../../models/account.models';
import { AccountService } from '../../services/account.service';

@Component({
  selector: 'app-account-overview-page',
  standalone: true,
  imports: [RouterLink, DatePipe, AccountShell, AccountStatCard, RecentlyViewedSection],
  templateUrl: './account-overview.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountOverviewPage implements OnInit {
  private readonly accountService = inject(AccountService);
  private readonly seoService = inject(SeoService);
  protected readonly authService = inject(AuthService);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly summary = signal<AccountSummary | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Account Overview | Aurelia Commerce',
      description: 'Manage your customer profile, preferences, and account security.',
      canonicalPath: '/account',
      robots: 'noindex, nofollow',
    });

    this.loadOverview();
  }

  protected loadOverview(): void {
    this.loading.set(true);
    this.error.set(null);

    this.accountService.getAccountOverview().subscribe({
      next: (data) => {
        this.summary.set(data.accountSummary);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Unable to load your account summary right now.');
        this.loading.set(false);
      },
    });
  }
}
