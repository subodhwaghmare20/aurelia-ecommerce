import { DatePipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit, signal } from '@angular/core';
import { SeoService } from '../../../../../core/services/seo.service';
import { StorefrontPreviewService } from '../../../../../core/services/storefront-preview.service';
import type { NotificationPagination } from '../../../../notifications/models/notification.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminAuditIntegrityReport, AdminAuditLogItem } from '../../models/security.models';
import { AdminSecurityApiService } from '../../services/admin-security.service';

@Component({
  selector: 'app-admin-audit-logs-page',
  standalone: true,
  imports: [AdminLayoutComponent, DatePipe, JsonPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Security" pageTitle="Append-Only Audit Log Explorer">
      <div style="display: grid; gap: 1.15rem">
        <section
          class="admin-card"
          style="
            padding: 1rem;
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 0.75rem;
          "
        >
          <div>
            <h2 style="margin: 0; font-size: 1rem">Tamper-Evident Chain Verification</h2>
            <p style="margin: 0.2rem 0 0; font-size: 0.82rem; color: #64748b">
              Audits canonical HMAC-SHA256 sequence continuity across chained records. Records
              cannot be edited or deleted via admin APIs.
            </p>
          </div>
          <button
            type="button"
            class="admin-btn"
            [disabled]="verifying()"
            (click)="runIntegrityCheck()"
          >
            {{ verifying() ? 'Verifying Chain...' : 'Verify Chain Integrity' }}
          </button>
        </section>

        @if (integrity(); as report) {
          <div
            class="auth-alert"
            [class.auth-alert--success]="report.valid"
            [class.auth-alert--error]="!report.valid"
            role="status"
          >
            <strong>
              {{
                report.valid
                  ? 'Chain Verified cleanly'
                  : 'Integrity Issue Detected at Seq #' + report.firstBrokenSequence
              }}
            </strong>
            — Chained verified: {{ report.chainedRecordsVerified }}, Legacy skipped:
            {{ report.legacyRecordsSkipped }}. {{ report.disclaimer }}
          </div>
        }

        <section class="admin-card" style="padding: 1.15rem">
          <div
            style="
              display: flex;
              gap: 0.6rem;
              flex-wrap: wrap;
              align-items: center;
              margin-bottom: 1rem;
            "
          >
            <input
              type="search"
              placeholder="Search action, correlation ID, resource..."
              style="padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem; min-width: 240px"
              [value]="searchQuery()"
              (input)="searchQuery.set($any($event.target).value)"
              (keyup.enter)="loadPage(1)"
            />
            <select
              aria-label="Filter audit outcome"
              style="padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
              [value]="outcomeFilter()"
              (change)="outcomeFilter.set($any($event.target).value); loadPage(1)"
            >
              <option value="all">All Outcomes</option>
              <option value="success">Success</option>
              <option value="failure">Failure</option>
              <option value="blocked">Blocked</option>
            </select>
            <select
              aria-label="Filter actor type"
              style="padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 0.45rem"
              [value]="actorTypeFilter()"
              (change)="actorTypeFilter.set($any($event.target).value); loadPage(1)"
            >
              <option value="all">All Actors</option>
              <option value="customer">Customer</option>
              <option value="admin">Admin</option>
              <option value="system">System</option>
              <option value="external_provider">External Provider</option>
            </select>
            <button type="button" class="admin-btn admin-btn--secondary" (click)="loadPage(1)">
              Search
            </button>
          </div>

          @if (loading()) {
            <p style="color: #64748b">Loading audit trail...</p>
          } @else if (items().length === 0) {
            <p style="color: #64748b">No audit entries matched these filters.</p>
          } @else {
            <div style="overflow-x: auto">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Seq</th>
                    <th>Event / Action</th>
                    <th>Actor</th>
                    <th>Resource</th>
                    <th>Outcome</th>
                    <th>Timestamp</th>
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of items(); track row.id) {
                    <tr>
                      <td>{{ row.sequenceNumber ?? '—' }}</td>
                      <td>
                        <strong>{{ row.eventType }}</strong>
                        <div style="font-size: 0.76rem; color: #64748b">{{ row.action }}</div>
                      </td>
                      <td>{{ row.actorType }}</td>
                      <td style="font-size: 0.8rem">{{ row.targetResource || '—' }}</td>
                      <td>{{ row.outcome }}</td>
                      <td>{{ row.createdAt | date: 'short' }}</td>
                      <td>
                        <button
                          type="button"
                          class="admin-btn admin-btn--secondary"
                          (click)="selected.set(row)"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (pagination(); as pg) {
              <div
                style="
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                  margin-top: 1rem;
                "
              >
                <span style="font-size: 0.84rem; color: #64748b">
                  Page {{ pg.page }} of {{ pg.totalPages }} ({{ pg.totalItems }} entries)
                </span>
                <div style="display: flex; gap: 0.5rem">
                  <button
                    type="button"
                    class="admin-btn admin-btn--secondary"
                    [disabled]="!pg.hasPreviousPage"
                    (click)="loadPage(pg.page - 1)"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    class="admin-btn admin-btn--secondary"
                    [disabled]="!pg.hasNextPage"
                    (click)="loadPage(pg.page + 1)"
                  >
                    Next
                  </button>
                </div>
              </div>
            }
          }
        </section>

        @if (selected(); as detail) {
          <section class="admin-card" style="padding: 1.15rem">
            <div style="display: flex; justify-content: space-between; align-items: center">
              <h3 style="margin: 0">Audit Record #{{ detail.sequenceNumber ?? detail.id }}</h3>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="selected.set(null)"
              >
                Close
              </button>
            </div>
            <p style="font-size: 0.84rem; color: #475569">
              Correlation ID: <code>{{ detail.correlationId || 'N/A' }}</code> · IP:
              <code>{{ detail.ipAddress }}</code>
            </p>
            <p style="font-size: 0.84rem; color: #475569">
              Record Hash: <code>{{ detail.recordHash || 'Legacy record (unhashed)' }}</code>
            </p>
            @if (detail.previousStateSummary || detail.newStateSummary) {
              <pre
                style="background: #f8fafc; padding: 0.75rem; border-radius: 0.5rem; overflow-x: auto"
                >{{
                  { previous: detail.previousStateSummary, next: detail.newStateSummary } | json
                }}</pre>
            }
          </section>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminAuditLogsPage implements OnInit {
  private readonly api = inject(AdminSecurityApiService);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(StorefrontPreviewService);

  protected readonly items = signal<readonly AdminAuditLogItem[]>([]);
  protected readonly pagination = signal<NotificationPagination | null>(null);
  protected readonly integrity = signal<AdminAuditIntegrityReport | null>(null);
  protected readonly selected = signal<AdminAuditLogItem | null>(null);
  protected readonly loading = signal(false);
  protected readonly verifying = signal(false);

  protected readonly searchQuery = signal('');
  protected readonly outcomeFilter = signal('all');
  protected readonly actorTypeFilter = signal('all');

  public ngOnInit(): void {
    this.seo.updateMetadata({
      title: 'Audit Log Explorer | Admin',
      description: 'Inspect redacted append-only audit logs and verify chain integrity.',
      canonicalPath: '/admin/security/audit-logs',
      robots: 'noindex, nofollow',
    });
    this.loadPage(1);
  }

  protected loadPage(page: number): void {
    this.loading.set(true);
    this.api
      .listAuditLogs({
        search: this.searchQuery(),
        outcome: this.outcomeFilter(),
        actorType: this.actorTypeFilter(),
        page,
        limit: 25,
      })
      .subscribe({
        next: (data) => {
          this.items.set(data.items);
          this.pagination.set(data.pagination);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.toast.showToast('Unable to load audit logs.');
        },
      });
  }

  protected runIntegrityCheck(): void {
    this.verifying.set(true);
    this.api.verifyAuditIntegrity(500).subscribe({
      next: (report) => {
        this.integrity.set(report);
        this.verifying.set(false);
      },
      error: () => {
        this.verifying.set(false);
        this.toast.showToast('Audit integrity check failed.');
      },
    });
  }
}
