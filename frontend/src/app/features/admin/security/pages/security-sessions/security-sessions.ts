import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type OnInit,
  signal,
} from '@angular/core';
import { AuthorizationService } from '../../../../../core/authorization/services/authorization.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../../core/services/storefront-preview.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminSecuritySessionItem } from '../../models/security.models';
import { AdminSecurityApiService } from '../../services/admin-security.service';

@Component({
  selector: 'app-admin-security-sessions-page',
  standalone: true,
  imports: [AdminLayoutComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Security" pageTitle="Session & Token Governance">
      <section class="admin-card" style="padding: 1.15rem">
        <div
          style="
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 1rem;
          "
        >
          <p style="margin: 0; color: #475569; font-size: 0.9rem">
            Inspect session device fingerprints, IPs, and expiration windows without exposing token
            secrets.
          </p>
          <label style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.88rem">
            <input
              type="checkbox"
              [checked]="activeOnly()"
              (change)="activeOnly.set($any($event.target).checked); load()"
            />
            Active sessions only
          </label>
        </div>

        @if (loading()) {
          <p style="color: #64748b">Loading session telemetry...</p>
        } @else if (sessions().length === 0) {
          <p style="color: #64748b">No sessions found.</p>
        } @else {
          <div style="overflow-x: auto">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Device</th>
                  <th>IP</th>
                  <th>Status</th>
                  <th>Last Used</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                @for (sess of sessions(); track sess.id) {
                  <tr>
                    <td>
                      <strong>{{ sess.userName || sess.userId }}</strong>
                      <div style="font-size: 0.76rem; color: #64748b">
                        {{ sess.userEmail || '—' }}
                      </div>
                    </td>
                    <td>{{ sess.deviceLabel }}</td>
                    <td>{{ sess.ipAddress }}</td>
                    <td>{{ sess.isActive ? 'Active' : sess.revocationReason || 'Expired' }}</td>
                    <td>{{ sess.lastUsedAt | date: 'short' }}</td>
                    <td>
                      @if (sess.isActive && canRevoke()) {
                        <button
                          type="button"
                          class="admin-btn admin-btn--secondary"
                          (click)="revoke(sess.id)"
                        >
                          Revoke
                        </button>
                      } @else {
                        <span>—</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </app-admin-layout>
  `,
})
export class AdminSecuritySessionsPage implements OnInit {
  private readonly api = inject(AdminSecurityApiService);
  private readonly authorization = inject(AuthorizationService);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(StorefrontPreviewService);

  protected readonly sessions = signal<readonly AdminSecuritySessionItem[]>([]);
  protected readonly activeOnly = signal(true);
  protected readonly loading = signal(false);

  protected readonly canRevoke = computed(() =>
    this.authorization.hasPermission('security:sessions:revoke'),
  );

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Session Governance | Admin',
      description: 'Inspect and revoke compromised refresh sessions securely.',
      canonicalPath: '/admin/security/sessions',
      robots: 'noindex, nofollow',
    });
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api.listSessions({ activeOnly: this.activeOnly(), page: 1, limit: 25 }).subscribe({
      next: (data) => {
        this.sessions.set(data.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.showToast('Unable to load security sessions.');
      },
    });
  }

  protected revoke(sessionId: string): void {
    this.api.revokeSession(sessionId).subscribe({
      next: () => {
        this.toast.showToast('Session revoked cleanly.');
        this.load();
      },
      error: () => this.toast.showToast('Unable to revoke session.'),
    });
  }
}
