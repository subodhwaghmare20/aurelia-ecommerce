import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthorizationService } from '../../../../../core/authorization/services/authorization.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminSecurityOverview, AdminSecurityTrendPoint } from '../../models/security.models';
import { AdminSecurityApiService } from '../../services/admin-security.service';

@Component({
  selector: 'app-admin-security-overview-page',
  standalone: true,
  imports: [AdminLayoutComponent, RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Security" pageTitle="Security Governance & Overview">
      <div style="display: grid; gap: 1.25rem">
        <nav aria-label="Security tools" style="display: flex; gap: 0.5rem; flex-wrap: wrap">
          <a routerLink="/admin/security" class="admin-btn">Overview</a>
          <a routerLink="/admin/security/events" class="admin-btn admin-btn--secondary">
            Security Events
          </a>
          @if (canViewAuditLogs()) {
            <a routerLink="/admin/security/audit-logs" class="admin-btn admin-btn--secondary">
              Audit Logs
            </a>
          }
          <a routerLink="/admin/security/sessions" class="admin-btn admin-btn--secondary">
            Sessions
          </a>
          @if (canViewSettings()) {
            <a routerLink="/admin/security/settings" class="admin-btn admin-btn--secondary">
              Posture &amp; Settings
            </a>
          }
        </nav>

        @if (error()) {
          <div class="auth-alert auth-alert--error" role="alert">{{ error() }}</div>
        }

        @if (overview(); as ov) {
          <section
            aria-label="Security metrics"
            style="
              display: grid;
              grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
              gap: 0.85rem;
            "
          >
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Open Security Events</div>
              <div style="font-size: 1.45rem; font-weight: 700">{{ ov.openEventsCount }}</div>
              <div style="font-size: 0.74rem; color: #dc2626">
                {{ ov.criticalOrHighOpenCount }} high / critical
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Investigating</div>
              <div style="font-size: 1.45rem; font-weight: 700">
                {{ ov.investigatingEventsCount }}
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Failed Logins (24h)</div>
              <div style="font-size: 1.45rem; font-weight: 700">{{ ov.failedLoginsLast24h }}</div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Rate-Limit Blocks (24h)</div>
              <div style="font-size: 1.45rem; font-weight: 700">
                {{ ov.rateLimitIncidentsLast24h }}
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Active Refresh Sessions</div>
              <div style="font-size: 1.45rem; font-weight: 700">{{ ov.activeSessionsCount }}</div>
              <div style="font-size: 0.74rem; color: #64748b">
                {{ ov.sessionRevocationsLast24h }} revocations (24h)
              </div>
            </div>
            <div class="admin-card" style="padding: 1rem">
              <div style="font-size: 0.78rem; color: #64748b">Admin Audit Actions (24h)</div>
              <div style="font-size: 1.45rem; font-weight: 700">{{ ov.adminActionsLast24h }}</div>
            </div>
          </section>

          <section class="admin-card" style="padding: 1.15rem">
            <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem">
              7-Day Suspicious Activity Trends
            </h2>
            @if (trends().length === 0) {
              <p style="color: #64748b">No trend points recorded yet.</p>
            } @else {
              <div style="overflow-x: auto">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Date (UTC)</th>
                      <th>Failed Logins</th>
                      <th>Blocked Requests</th>
                      <th>Security Events</th>
                      <th>Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (pt of trends(); track pt.date) {
                      <tr>
                        <td>{{ pt.date }}</td>
                        <td>{{ pt.failedLogins }}</td>
                        <td>{{ pt.blockedRequests }}</td>
                        <td>{{ pt.securityEvents }}</td>
                        <td>{{ pt.adminActions }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>

          <section class="admin-card" style="padding: 1.15rem">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 0.75rem;
              "
            >
              <h2 style="margin: 0; font-size: 1.05rem">Recent Security Events</h2>
              <a routerLink="/admin/security/events" class="auth-link">Manage All Events →</a>
            </div>
            @if (ov.recentEvents.length === 0) {
              <p style="color: #64748b">No security alerts detected cleanly.</p>
            } @else {
              <div style="overflow-x: auto">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Event Type</th>
                      <th>Severity</th>
                      <th>Status</th>
                      <th>IP</th>
                      <th>Description</th>
                      <th>Detected</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (ev of ov.recentEvents; track ev.id) {
                      <tr>
                        <td>
                          <strong>{{ ev.eventType }}</strong>
                        </td>
                        <td>{{ ev.severity }}</td>
                        <td>{{ ev.status }}</td>
                        <td>{{ ev.ipAddress }}</td>
                        <td>{{ ev.description }}</td>
                        <td>{{ ev.detectedAt | date: 'short' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminSecurityOverviewPage implements OnInit {
  private readonly api = inject(AdminSecurityApiService);
  private readonly authorization = inject(AuthorizationService);
  private readonly seo = inject(SeoService);

  protected readonly overview = signal<AdminSecurityOverview | null>(null);
  protected readonly trends = signal<readonly AdminSecurityTrendPoint[]>([]);
  protected readonly error = signal<string | null>(null);

  protected readonly canViewAuditLogs = () => this.authorization.hasPermission('audit-logs:read');
  protected readonly canViewSettings = () =>
    this.authorization.hasPermission('security:settings:read');

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Security Overview | Admin',
      description: 'Monitor authentication security, suspicious events, and session telemetry.',
      canonicalPath: '/admin/security',
      robots: 'noindex, nofollow',
    });

    this.api.getOverview().subscribe({
      next: (data) => this.overview.set(data),
      error: () => this.error.set('Unable to load security overview metrics.'),
    });

    this.api.getTrends(7).subscribe({
      next: (series) => this.trends.set(series),
      error: () => undefined,
    });
  }
}
