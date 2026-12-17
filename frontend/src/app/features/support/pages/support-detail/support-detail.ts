import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CustomerSupportService } from '../../services/support.service';

@Component({
  selector: 'app-customer-support-detail-page',
  standalone: true,
  imports: [RouterLink, DatePipe, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div style="margin-bottom: 1rem">
          <a routerLink="/account/support" class="auth-btn auth-btn--secondary" style="width: auto">
            ← Back to Support Tickets
          </a>
        </div>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert">{{ err }}</div>
        } @else if (supportService.loading() && !supportService.currentTicket()) {
          <div class="acct-skeleton" style="height: 240px" aria-busy="true"></div>
        } @else if (supportService.currentTicket(); as ticket) {
          <div
            style="
              display: flex;
              flex-wrap: wrap;
              justify-content: space-between;
              gap: 1rem;
              padding-bottom: 1rem;
              border-bottom: 1px solid #e2e8f0;
            "
          >
            <div>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                <code>{{ ticket.ticketNumber }}</code> · {{ ticket.category.replace('_', ' ') }}
              </p>
              <h2 class="acct-card__title" style="margin: 0.25rem 0">{{ ticket.subject }}</h2>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                Created {{ ticket.createdAt | date: 'medium' }}
                @if (ticket.relatedOrderNumber) {
                  · Related Order:
                  <a [routerLink]="['/account/orders', ticket.relatedOrderNumber]">
                    {{ ticket.relatedOrderNumber }}
                  </a>
                }
              </p>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center">
              <span class="ord-pay-pill">{{ ticket.status.replace('_', ' ') }}</span>
              <span class="ord-chip">Priority: {{ ticket.priority }}</span>

              @if (ticket.canClose) {
                <button
                  type="button"
                  class="auth-btn auth-btn--secondary"
                  style="width: auto"
                  [disabled]="supportService.submitting()"
                  (click)="onCloseTicket(ticket.id)"
                >
                  Close Ticket
                </button>
              }
              @if (ticket.canReopen) {
                <button
                  type="button"
                  class="auth-btn"
                  style="width: auto"
                  [disabled]="supportService.submitting()"
                  (click)="onReopenTicket(ticket.id)"
                >
                  Reopen Ticket
                </button>
              }
            </div>
          </div>

          @if (ticket.resolution?.summary) {
            <div class="auth-alert" style="margin-top: 1rem; background: #ecfdf5; color: #065f46">
              <strong>Resolution:</strong> {{ ticket.resolution!.summary }}
            </div>
          }

          @if (ticket.attachments.length > 0) {
            <div style="margin-top: 1rem">
              <strong>Initial Attachments:</strong>
              <ul style="margin: 0.35rem 0 0; padding-left: 1.25rem">
                @for (att of ticket.attachments; track att.id) {
                  <li>
                    <a [href]="att.accessUrl" target="_blank" rel="noopener noreferrer">
                      {{ att.fileName }}
                    </a>
                  </li>
                }
              </ul>
            </div>
          }

          <div style="display: grid; gap: 0.85rem; margin-top: 1.25rem">
            <h3 style="margin: 0">Conversation</h3>
            @for (msg of ticket.messages; track msg.id) {
              <article
                style="padding: 0.9rem 1rem; border: 1px solid #e2e8f0; border-radius: 10px"
                [style.background]="msg.senderRole === 'customer' ? '#f8fafc' : '#eff6ff'"
              >
                <div
                  style="
                    display: flex;
                    justify-content: space-between;
                    font-size: 0.85rem;
                    margin-bottom: 0.35rem;
                  "
                >
                  <strong>{{ msg.senderName }} ({{ msg.senderRole }})</strong>
                  <span style="color: #64748b">{{ msg.createdAt | date: 'short' }}</span>
                </div>
                <p style="margin: 0; white-space: pre-wrap">{{ msg.message }}</p>
                @if (msg.attachments.length > 0) {
                  <div style="margin-top: 0.5rem; font-size: 0.85rem">
                    @for (att of msg.attachments; track att.id) {
                      <a
                        [href]="att.accessUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        style="margin-right: 0.75rem"
                      >
                        📎 {{ att.fileName }}
                      </a>
                    }
                  </div>
                }
              </article>
            }
          </div>

          @if (ticket.status !== 'closed') {
            <form
              (ngSubmit)="onSendReply(ticket.id)"
              style="margin-top: 1.25rem; display: grid; gap: 0.75rem"
            >
              <label for="ticket-reply" style="font-weight: 600">Add Reply</label>
              <textarea
                id="ticket-reply"
                name="replyText"
                rows="3"
                class="auth-input"
                placeholder="Write a reply to customer support..."
                [ngModel]="replyText()"
                (ngModelChange)="replyText.set($event)"
              ></textarea>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                (change)="onReplyFilesSelected($event)"
              />
              <div>
                <button
                  type="submit"
                  class="auth-btn"
                  style="width: auto"
                  [disabled]="supportService.submitting()"
                >
                  {{ supportService.submitting() ? 'Sending...' : 'Send Reply' }}
                </button>
              </div>
            </form>
          } @else {
            <p style="margin-top: 1.25rem; color: #64748b">
              This ticket is closed.
              @if (ticket.canReopen) {
                Use "Reopen Ticket" above if you still need assistance.
              }
            </p>
          }
        }
      </div>
    </app-account-shell>
  `,
})
export class CustomerSupportDetailPage implements OnInit {
  protected readonly supportService = inject(CustomerSupportService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly replyText = signal('');
  protected readonly replyFiles = signal<readonly File[]>([]);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const ticketId = this.route.snapshot?.paramMap?.get('ticketId') ?? '';
    this.seoService.updateMetadata({
      title: 'Ticket Details | Aurelia Commerce',
      description: 'Inspect support ticket conversation and status.',
      canonicalPath: '/account/support',
      robots: 'noindex, nofollow',
    });
    if (this.platformService.isBrowser && ticketId) {
      this.supportService.getTicket(ticketId).subscribe({
        error: () => this.error.set('Support ticket not found.'),
      });
    }
  }

  protected onReplyFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.replyFiles.set(input.files ? Array.from(input.files).slice(0, 5) : []);
  }

  protected onSendReply(ticketId: string): void {
    const msg = this.replyText().trim();
    if (msg.length < 2) {
      this.error.set('Reply message must be at least 2 characters.');
      return;
    }
    this.error.set(null);
    this.supportService.replyToTicket(ticketId, msg, this.replyFiles()).subscribe({
      next: () => {
        this.replyText.set('');
        this.replyFiles.set([]);
      },
      error: (err: unknown) => {
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.error.set(body?.message || 'Unable to post reply.');
      },
    });
  }

  protected onCloseTicket(ticketId: string): void {
    this.supportService.closeTicket(ticketId).subscribe({
      error: (err: unknown) => {
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.error.set(body?.message || 'Unable to close ticket.');
      },
    });
  }

  protected onReopenTicket(ticketId: string): void {
    this.supportService.reopenTicket(ticketId).subscribe({
      error: (err: unknown) => {
        const body =
          err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
        this.error.set(body?.message || 'Unable to reopen ticket.');
      },
    });
  }
}
