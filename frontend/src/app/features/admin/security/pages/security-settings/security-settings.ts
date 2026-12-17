import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminSecuritySettingsSummary } from '../../models/security.models';
import { AdminSecurityApiService } from '../../services/admin-security.service';

@Component({
  selector: 'app-admin-security-settings-page',
  standalone: true,
  imports: [AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Security" pageTitle="Security Configuration & Posture">
      <section class="admin-card" style="padding: 1.15rem">
        @if (error()) {
          <div class="auth-alert auth-alert--error" role="alert">{{ error() }}</div>
        } @else if (settings(); as cfg) {
          <div class="auth-alert auth-alert--success" role="status" style="margin-bottom: 1rem">
            {{ cfg.controlsDisclaimer }}
          </div>
          <table class="admin-table">
            <tbody>
              <tr>
                <th>Runtime Environment</th>
                <td>{{ cfg.environment }}</td>
              </tr>
              <tr>
                <th>Access / Refresh Token Lifetimes</th>
                <td>{{ cfg.jwtAccessExpiry }} / {{ cfg.jwtRefreshExpiry }}</td>
              </tr>
              <tr>
                <th>Cookie Security</th>
                <td>Secure={{ cfg.cookieSecure }}, SameSite={{ cfg.cookieSameSite }}</td>
              </tr>
              <tr>
                <th>Audit Log Retention</th>
                <td>{{ cfg.auditRetentionDays }} days</td>
              </tr>
              <tr>
                <th>Suspicious Failed Login Rule Threshold</th>
                <td>
                  {{ cfg.suspiciousFailedLoginsThreshold }} attempts /
                  {{ cfg.suspiciousWindowMs / 60000 }} mins
                </td>
              </tr>
              <tr>
                <th>Rate-Limit Spike Threshold</th>
                <td>{{ cfg.rateLimitSpikeThreshold }} hits / window</td>
              </tr>
              <tr>
                <th>Trusted CORS Frontend Origins</th>
                <td>{{ cfg.allowedCorsOriginsCount }} configured origin(s)</td>
              </tr>
            </tbody>
          </table>
        } @else {
          <p style="color: #64748b">Loading security posture...</p>
        }
      </section>
    </app-admin-layout>
  `,
})
export class AdminSecuritySettingsPage implements OnInit {
  private readonly api = inject(AdminSecurityApiService);
  private readonly seo = inject(SeoService);

  protected readonly settings = signal<AdminSecuritySettingsSummary | null>(null);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Security Posture | Admin',
      description: 'Read-only runtime security posture and environment thresholds.',
      canonicalPath: '/admin/security/settings',
      robots: 'noindex, nofollow',
    });

    this.api.getSettingsSummary().subscribe({
      next: (data) => this.settings.set(data),
      error: () => this.error.set('Super-admin privilege is required to view security settings.'),
    });
  }
}
