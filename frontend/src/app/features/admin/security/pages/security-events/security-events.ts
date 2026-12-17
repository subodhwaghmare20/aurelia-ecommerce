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
import type { NotificationPagination } from '../../../../notifications/models/notification.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminSecurityEventItem, SecurityEventStatus } from '../../models/security.models';
import { AdminSecurityApiService } from '../../services/admin-security.service';

@Component({
  selector: 'app-admin-security-events-page',
  standalone: true,
  imports: [AdminLayoutComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Security" pageTitle="Suspicious Activity & Security Events">
      <div style="display: grid; gap: 1.15rem">
        <section class="admin-card" style="padding: 1.15rem">
          <div style="display: flex; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 1rem">
            <select
              aria-label="Filter status"
              style="padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
              [value]="statusFilter()"
              (change)="statusFilter.set($any($event.target).value); loadPage(1)"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
            <select
              aria-label="Filter severity"
              style="padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
              [value]="severityFilter()"
              (change)="severityFilter.set($any($event.target).value); loadPage(1)"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          @if (loading()) {
            <p style="color: #64748b">Loading security events...</p>
          } @else if (events().length === 0) {
            <p style="color: #64748b">No security events matched the filter.</p>
          } @else {
            <div style="overflow-x: auto">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Rule / Type</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Observed</th>
                    <th>IP</th>
                    <th>Detected</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (ev of events(); track ev.id) {
                    <tr>
                      <td>
                        <strong>{{ ev.eventType }}</strong>
                        <div style="font-size: 0.76rem; color: #64748b">{{ ev.detectionRule }}</div>
                      </td>
                      <td>{{ ev.severity }}</td>
                      <td>{{ ev.status }}</td>
                      <td>{{ ev.observedCount }} / {{ ev.thresholdValue }}</td>
                      <td>{{ ev.ipAddress }}</td>
                      <td>{{ ev.detectedAt | date: 'short' }}</td>
                      <td>
                        <button
                          type="button"
                          class="admin-btn admin-btn--secondary"
                          (click)="selected.set(ev)"
                        >
                          Investigate
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        @if (selected(); as detail) {
          <section class="admin-card" style="padding: 1.15rem">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <h3 style="margin: 0">{{ detail.eventType }} ({{ detail.severity }})</h3>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="selected.set(null)"
              >
                Close
              </button>
            </div>
            <p style="color: #334155">{{ detail.description }}</p>

            @if (canManage()) {
              <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 0.75rem 0">
                <button
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="setStatus(detail.id, 'investigating')"
                >
                  Mark Investigating
                </button>
                <button type="button" class="admin-btn" (click)="setStatus(detail.id, 'resolved')">
                  Mark Resolved
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="setStatus(detail.id, 'dismissed')"
                >
                  Dismiss False Positive
                </button>
              </div>

              <div style="display: flex; gap: 0.5rem; margin-top: 0.75rem">
                <input
                  type="text"
                  placeholder="Add investigation note..."
                  style="flex: 1; padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
                  [value]="noteDraft()"
                  (input)="noteDraft.set($any($event.target).value)"
                />
                <button
                  type="button"
                  class="admin-btn admin-btn--secondary"
                  (click)="addNote(detail.id)"
                >
                  Save Note
                </button>
              </div>
            }

            @if (detail.investigationNotes.length > 0) {
              <ul style="margin-top: 0.85rem; padding-left: 1.15rem">
                @for (note of detail.investigationNotes; track note.id) {
                  <li style="margin-bottom: 0.4rem; font-size: 0.86rem">
                    <strong>{{ note.authorName }}:</strong> {{ note.note }}
                    <span style="color: #64748b">({{ note.createdAt | date: 'short' }})</span>
                  </li>
                }
              </ul>
            }
          </section>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminSecurityEventsPage implements OnInit {
  private readonly api = inject(AdminSecurityApiService);
  private readonly authorization = inject(AuthorizationService);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(StorefrontPreviewService);

  protected readonly events = signal<readonly AdminSecurityEventItem[]>([]);
  protected readonly pagination = signal<NotificationPagination | null>(null);
  protected readonly selected = signal<AdminSecurityEventItem | null>(null);
  protected readonly loading = signal(false);
  protected readonly statusFilter = signal('all');
  protected readonly severityFilter = signal('all');
  protected readonly noteDraft = signal('');

  protected readonly canManage = computed(() =>
    this.authorization.hasPermission('security:events:manage'),
  );

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Security Events | Admin',
      description: 'Investigate and resolve suspicious security event alerts.',
      canonicalPath: '/admin/security/events',
      robots: 'noindex, nofollow',
    });
    this.loadPage(1);
  }

  protected loadPage(page: number): void {
    this.loading.set(true);
    this.api
      .listEvents({
        status: this.statusFilter(),
        severity: this.severityFilter(),
        page,
        limit: 20,
      })
      .subscribe({
        next: (data) => {
          this.events.set(data.items);
          this.pagination.set(data.pagination);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.toast.showToast('Unable to load security events.');
        },
      });
  }

  protected setStatus(id: string, status: SecurityEventStatus): void {
    this.api
      .updateEventStatus(id, {
        status,
        resolutionSummary:
          status === 'dismissed'
            ? 'Marked as false positive during investigation'
            : status === 'resolved'
              ? 'Mitigated and verified'
              : undefined,
      })
      .subscribe({
        next: (updated) => {
          this.events.update((list) => list.map((e) => (e.id === updated.id ? updated : e)));
          this.selected.set(updated);
          this.toast.showToast(`Event status updated to ${status}.`);
        },
        error: () => this.toast.showToast('Failed to update event status.'),
      });
  }

  protected addNote(id: string): void {
    const text = this.noteDraft().trim();
    if (text.length < 3) {
      return;
    }
    this.api.addEventNote(id, text).subscribe({
      next: (updated) => {
        this.events.update((list) => list.map((e) => (e.id === updated.id ? updated : e)));
        this.selected.set(updated);
        this.noteDraft.set('');
        this.toast.showToast('Investigation note recorded.');
      },
      error: () => this.toast.showToast('Unable to save investigation note.'),
    });
  }
}
