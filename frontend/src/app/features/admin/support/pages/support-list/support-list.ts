import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-support-list-page',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Support & Operations" pageTitle="Support Desk">
      @if (adminService.supportSummary(); as summary) {
        <div class="adm-kpi-grid" style="margin-bottom: 1.25rem">
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Open Tickets</span>
            <strong class="adm-stat-card__value">{{ summary.openTickets }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Awaiting Response</span>
            <strong class="adm-stat-card__value">{{ summary.awaitingAdminResponse }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">High Priority</span>
            <strong class="adm-stat-card__value">{{ summary.highPriorityTickets }}</strong>
          </div>
          <div class="adm-stat-card">
            <span class="adm-stat-card__label">Resolved</span>
            <strong class="adm-stat-card__value">{{ summary.resolvedTickets }}</strong>
          </div>
        </div>
      }

      <div class="adm-card">
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem">
          <input
            type="search"
            class="adm-input"
            style="max-width: 240px"
            placeholder="Search ticket # or customer..."
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="loadTickets()"
          />
          <select
            class="adm-input"
            style="max-width: 170px"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadTickets()"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_for_admin">Awaiting Admin</option>
            <option value="waiting_for_customer">Awaiting Customer</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select
            class="adm-input"
            style="max-width: 150px"
            [ngModel]="priorityFilter()"
            (ngModelChange)="priorityFilter.set($event); loadTickets()"
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <button type="button" class="adm-btn adm-btn--primary" (click)="loadTickets()">
            Filter
          </button>
        </div>

        @if (error(); as err) {
          <div class="adm-alert adm-alert--danger" role="alert">{{ err }}</div>
        } @else if (adminService.tickets().length === 0 && !adminService.loading()) {
          <p style="color: #64748b">No support tickets match the selected filters.</p>
        } @else {
          <div style="overflow-x: auto">
            <table class="adm-table">
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Customer</th>
                  <th>Subject & Category</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assigned Agent</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                @for (t of adminService.tickets(); track t.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/admin/support', t.id]">
                        <strong>{{ t.ticketNumber }}</strong>
                      </a>
                    </td>
                    <td>
                      <div>{{ t.customer.name }}</div>
                      <small style="color: #64748b">{{ t.customer.email }}</small>
                    </td>
                    <td>
                      <div>{{ t.subject }}</div>
                      <small style="color: #64748b">{{ t.category.replace('_', ' ') }}</small>
                    </td>
                    <td>
                      <span class="adm-badge">{{ t.priority }}</span>
                    </td>
                    <td>
                      <span class="adm-badge">{{ t.status.replace('_', ' ') }}</span>
                    </td>
                    <td>{{ t.assignedAgentName || 'Unassigned' }}</td>
                    <td>{{ t.updatedAt | date: 'short' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminSupportListPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly platformService = inject(PlatformService);

  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly priorityFilter = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    if (this.platformService.isBrowser) {
      this.loadTickets();
    }
  }

  protected loadTickets(): void {
    this.error.set(null);
    this.adminService
      .loadSupportTickets({
        search: this.search(),
        status: this.statusFilter(),
        priority: this.priorityFilter(),
      })
      .subscribe({
        error: () => this.error.set('Unable to load admin support queue.'),
      });
  }
}
