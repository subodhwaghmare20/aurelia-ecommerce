import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../../core/models/api-response.model';
import { PlatformService } from '../../../../../core/services/platform.service';
import type {
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../../../support/models/support-returns.models';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-support-detail-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Support Desk" pageTitle="Ticket Workspace">
      <div style="margin-bottom: 1rem">
        <a routerLink="/admin/support" class="adm-btn adm-btn--ghost">← Back to Support Queue</a>
      </div>

      @if (error(); as err) {
        <div class="adm-alert adm-alert--danger" role="alert" style="margin-bottom: 1rem">
          {{ err }}
        </div>
      }

      @if (adminService.currentTicket(); as ticket) {
        <div class="adm-card" style="margin-bottom: 1.25rem">
          <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1rem">
            <div>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                <code>{{ ticket.ticketNumber }}</code> · {{ ticket.category.replace('_', ' ') }} ·
                Customer: <strong>{{ ticket.customer.name }}</strong> ({{ ticket.customer.email }})
              </p>
              <h2 style="margin: 0.25rem 0">{{ ticket.subject }}</h2>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center">
              <select
                aria-label="Assign agent"
                class="adm-input"
                style="width: auto"
                [ngModel]="ticket.assignedAgentId || ''"
                (ngModelChange)="onAssign(ticket.id, $event)"
              >
                <option value="">Unassigned</option>
                @for (agent of adminService.agents(); track agent.id) {
                  <option [value]="agent.id">{{ agent.name }} ({{ agent.role }})</option>
                }
              </select>

              <select
                aria-label="Ticket priority"
                class="adm-input"
                style="width: auto"
                [ngModel]="ticket.priority"
                (ngModelChange)="onPriorityChange(ticket.id, $event)"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>

              <select
                aria-label="Ticket status"
                class="adm-input"
                style="width: auto"
                [ngModel]="ticket.status"
                (ngModelChange)="onStatusChange(ticket.id, $event)"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="waiting_for_customer">Waiting Customer</option>
                <option value="waiting_for_admin">Waiting Admin</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>

          @if (ticket.relatedOrderSummary; as ord) {
            <div
              style="margin-top: 0.85rem; padding: 0.75rem; background: #f8fafc; border-radius: 8px"
            >
              <strong>Linked Order:</strong>
              <a [routerLink]="['/admin/orders', ord.id]">{{ ord.orderNumber }}</a>
              · {{ ord.fulfillmentStatus }} ·
              {{ ord.grandTotal | currency: 'INR' : 'symbol' : '1.2-2' }} · Payment:
              {{ ord.paymentStatus }}
            </div>
          }
        </div>

        <div
          style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.25rem"
        >
          <div class="adm-card">
            <h3 style="margin-top: 0">Customer Conversation</h3>
            <div style="display: grid; gap: 0.75rem; margin-bottom: 1rem">
              @for (msg of ticket.messages; track msg.id) {
                <div
                  style="padding: 0.75rem; border: 1px solid #e2e8f0; border-radius: 8px"
                  [style.background]="msg.senderRole === 'customer' ? '#f8fafc' : '#eff6ff'"
                >
                  <div style="display: flex; justify-content: space-between; font-size: 0.82rem">
                    <strong>{{ msg.senderName }} ({{ msg.senderRole }})</strong>
                    <span style="color: #64748b">{{ msg.createdAt | date: 'short' }}</span>
                  </div>
                  <p style="margin: 0.35rem 0 0; white-space: pre-wrap">{{ msg.message }}</p>
                </div>
              }
            </div>

            @if (ticket.status !== 'closed') {
              <form (ngSubmit)="onSendReply(ticket.id)" style="display: grid; gap: 0.65rem">
                <textarea
                  rows="3"
                  class="adm-input"
                  placeholder="Write customer-visible support reply..."
                  [ngModel]="replyText()"
                  name="replyText"
                  (ngModelChange)="replyText.set($event)"
                ></textarea>
                <button
                  type="submit"
                  class="adm-btn adm-btn--primary"
                  [disabled]="adminService.submitting()"
                >
                  Send Customer Reply
                </button>
              </form>
            }
          </div>

          <div class="adm-card">
            <h3 style="margin-top: 0">Private Internal Notes (Staff Only)</h3>
            <div style="display: grid; gap: 0.6rem; margin-bottom: 1rem">
              @if (ticket.internalNotes.length === 0) {
                <p style="color: #64748b; margin: 0">No internal notes logged yet.</p>
              }
              @for (note of ticket.internalNotes; track note.id) {
                <div
                  style="padding: 0.65rem; background: #fefce8; border: 1px solid #fef08a; border-radius: 8px"
                >
                  <div style="display: flex; justify-content: space-between; font-size: 0.8rem">
                    <strong>{{ note.authorName }}</strong>
                    <span>{{ note.createdAt | date: 'short' }}</span>
                  </div>
                  <p style="margin: 0.3rem 0 0; white-space: pre-wrap">{{ note.note }}</p>
                </div>
              }
            </div>

            <form (ngSubmit)="onAddNote(ticket.id)" style="display: grid; gap: 0.65rem">
              <textarea
                rows="3"
                class="adm-input"
                placeholder="Add private staff note (never shown to customer)..."
                [ngModel]="noteText()"
                name="noteText"
                (ngModelChange)="noteText.set($event)"
              ></textarea>
              <button
                type="submit"
                class="adm-btn adm-btn--ghost"
                [disabled]="adminService.submitting()"
              >
                Save Internal Note
              </button>
            </form>
          </div>
        </div>
      }
    </app-admin-layout>
  `,
})
export class AdminSupportDetailPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);

  protected readonly replyText = signal('');
  protected readonly noteText = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const ticketId = this.route.snapshot?.paramMap?.get('ticketId') ?? '';
    if (this.platformService.isBrowser && ticketId) {
      this.adminService.loadSupportAgents().subscribe({ error: () => undefined });
      this.adminService.getTicketDetail(ticketId).subscribe({
        error: () => this.error.set('Support ticket not found.'),
      });
    }
  }

  protected onAssign(ticketId: string, agentId: string): void {
    this.error.set(null);
    this.adminService.assignTicket(ticketId, agentId || null).subscribe({
      error: (err) => this.handleError(err),
    });
  }

  protected onPriorityChange(ticketId: string, priority: SupportTicketPriority): void {
    this.error.set(null);
    this.adminService.updateTicketPriority(ticketId, priority).subscribe({
      error: (err) => this.handleError(err),
    });
  }

  protected onStatusChange(ticketId: string, status: SupportTicketStatus): void {
    this.error.set(null);
    this.adminService
      .updateTicketStatus(
        ticketId,
        status,
        status === 'resolved' ? 'Resolved by support specialist.' : undefined,
      )
      .subscribe({ error: (err) => this.handleError(err) });
  }

  protected onSendReply(ticketId: string): void {
    const msg = this.replyText().trim();
    if (msg.length < 2) return;
    this.error.set(null);
    this.adminService.replyAsAdmin(ticketId, msg).subscribe({
      next: () => this.replyText.set(''),
      error: (err) => this.handleError(err),
    });
  }

  protected onAddNote(ticketId: string): void {
    const note = this.noteText().trim();
    if (note.length < 2) return;
    this.error.set(null);
    this.adminService.addSupportInternalNote(ticketId, note).subscribe({
      next: () => this.noteText.set(''),
      error: (err) => this.handleError(err),
    });
  }

  private handleError(err: unknown): void {
    const body =
      err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
    this.error.set(body?.message || 'Action could not be completed.');
  }
}
