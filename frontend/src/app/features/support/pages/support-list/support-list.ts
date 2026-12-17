import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import type { SupportTicketStatus } from '../../models/support-returns.models';
import { CustomerSupportService } from '../../services/support.service';

@Component({
  selector: 'app-customer-support-list-page',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div
          style="
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 1rem;
            margin-bottom: 1.25rem;
          "
        >
          <div>
            <h2 class="acct-card__title" style="margin: 0">Support Tickets</h2>
            <p class="acct-card__desc" style="margin: 0.25rem 0 0">
              Track customer support requests, replies, and resolutions.
            </p>
          </div>
          <a routerLink="/account/support/new" class="auth-btn" style="width: auto">
            + Create Support Ticket
          </a>
        </div>

        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem">
          <input
            type="search"
            class="auth-input"
            style="max-width: 260px"
            placeholder="Search ticket # or subject..."
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="loadTickets()"
          />
          <select
            class="auth-input"
            style="max-width: 200px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadTickets()"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_for_customer">Awaiting Your Reply</option>
            <option value="waiting_for_admin">Awaiting Support</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <button
            type="button"
            class="auth-btn auth-btn--secondary"
            style="width: auto"
            (click)="loadTickets()"
          >
            Search
          </button>
        </div>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert">{{ err }}</div>
        } @else if (supportService.loading() && supportService.tickets().length === 0) {
          <div class="acct-skeleton" style="height: 180px" aria-busy="true"></div>
        } @else if (supportService.tickets().length === 0) {
          <div class="ord-empty">
            <p style="margin: 0 0 0.75rem">You do not have any support tickets yet.</p>
            <a routerLink="/account/support/new" class="auth-btn" style="width: auto">
              Open a Support Ticket
            </a>
          </div>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table" style="width: 100%; border-collapse: collapse">
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Subject</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                @for (t of supportService.tickets(); track t.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/account/support', t.id]" style="font-weight: 600">
                        {{ t.ticketNumber }}
                      </a>
                    </td>
                    <td>
                      <div>{{ t.subject }}</div>
                      @if (t.relatedOrderNumber) {
                        <small style="color: #64748b">Order {{ t.relatedOrderNumber }}</small>
                      }
                    </td>
                    <td>{{ t.category.replace('_', ' ') }}</td>
                    <td>
                      <span class="ord-chip">{{ t.priority }}</span>
                    </td>
                    <td>
                      <span class="ord-pay-pill">{{ t.status.replace('_', ' ') }}</span>
                    </td>
                    <td>{{ t.createdAt | date: 'mediumDate' }}</td>
                    <td>{{ t.updatedAt | date: 'short' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerSupportListPage implements OnInit {
  protected readonly supportService = inject(CustomerSupportService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly search = signal('');
  protected readonly statusFilter = signal<SupportTicketStatus | ''>('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Support Tickets | Aurelia Commerce',
      description: 'View and manage your customer support requests.',
      canonicalPath: '/account/support',
      robots: 'noindex, nofollow',
    });
    if (this.platformService.isBrowser) {
      this.loadTickets();
    }
  }

  protected loadTickets(page = 1): void {
    this.error.set(null);
    this.supportService
      .loadMyTickets({
        page,
        status: this.statusFilter(),
        search: this.search(),
      })
      .subscribe({
        error: () => this.error.set('Unable to load your support tickets right now.'),
      });
  }
}
