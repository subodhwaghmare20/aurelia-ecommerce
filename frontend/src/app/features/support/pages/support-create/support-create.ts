import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../core/models/api-response.model';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import type {
  SupportTicketCategory,
  SupportTicketPriority,
} from '../../models/support-returns.models';
import { CustomerSupportService } from '../../services/support.service';

@Component({
  selector: 'app-customer-support-create-page',
  standalone: true,
  imports: [RouterLink, FormsModule, AccountShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-account-shell>
      <div class="acct-card">
        <div style="margin-bottom: 1rem">
          <a routerLink="/account/support" class="auth-btn auth-btn--secondary" style="width: auto">
            ← Back to Support Tickets
          </a>
        </div>

        <h2 class="acct-card__title">Create Support Ticket</h2>
        <p class="acct-card__desc">
          Describe your issue cleanly and attach screenshots or receipts if applicable.
        </p>

        @if (error(); as err) {
          <div class="auth-alert auth-alert--error" role="alert" style="margin-bottom: 1rem">
            {{ err }}
          </div>
        }

        <form (ngSubmit)="onSubmit()" style="display: grid; gap: 1rem; max-width: 680px">
          <div>
            <label
              for="ticket-subject"
              style="display: block; font-weight: 600; margin-bottom: 0.35rem"
            >
              Subject
            </label>
            <input
              id="ticket-subject"
              name="subject"
              type="text"
              required
              minlength="4"
              maxlength="200"
              class="auth-input"
              placeholder="Briefly summarize the issue"
              [ngModel]="subject()"
              (ngModelChange)="subject.set($event)"
            />
          </div>

          <div
            style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem"
          >
            <div>
              <label
                for="ticket-category"
                style="display: block; font-weight: 600; margin-bottom: 0.35rem"
              >
                Category
              </label>
              <select
                id="ticket-category"
                name="category"
                class="auth-input"
                [ngModel]="category()"
                (ngModelChange)="category.set($event)"
              >
                <option value="order_issue">Order Issue</option>
                <option value="payment_issue">Payment Issue</option>
                <option value="delivery_issue">Delivery Issue</option>
                <option value="damaged_product">Damaged Product</option>
                <option value="missing_product">Missing Product</option>
                <option value="product_quality">Product Quality</option>
                <option value="return_request">Return Request</option>
                <option value="refund_issue">Refund Issue</option>
                <option value="account_issue">Account Issue</option>
                <option value="general_question">General Question</option>
              </select>
            </div>

            <div>
              <label
                for="ticket-priority"
                style="display: block; font-weight: 600; margin-bottom: 0.35rem"
              >
                Priority
              </label>
              <select
                id="ticket-priority"
                name="priority"
                class="auth-input"
                [ngModel]="priority()"
                (ngModelChange)="priority.set($event)"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label
              for="ticket-order"
              style="display: block; font-weight: 600; margin-bottom: 0.35rem"
            >
              Related Order Number (optional)
            </label>
            <input
              id="ticket-order"
              name="orderNumber"
              type="text"
              class="auth-input"
              placeholder="e.g. ORD-20261207-XXXXXX"
              [ngModel]="orderNumber()"
              (ngModelChange)="orderNumber.set($event)"
            />
          </div>

          <div>
            <label
              for="ticket-description"
              style="display: block; font-weight: 600; margin-bottom: 0.35rem"
            >
              Description
            </label>
            <textarea
              id="ticket-description"
              name="description"
              rows="5"
              required
              minlength="10"
              maxlength="5000"
              class="auth-input"
              placeholder="Share clear details so our support team can resolve this quickly..."
              [ngModel]="description()"
              (ngModelChange)="description.set($event)"
            ></textarea>
          </div>

          <div>
            <label
              for="ticket-attachments"
              style="display: block; font-weight: 600; margin-bottom: 0.35rem"
            >
              Attachments (JPG, PNG, WebP, or PDF, up to 5 files, max 5 MB each)
            </label>
            <input
              id="ticket-attachments"
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              (change)="onFilesSelected($event)"
            />
            @if (selectedFiles().length > 0) {
              <p style="font-size: 0.85rem; color: #475569; margin: 0.35rem 0 0">
                {{ selectedFiles().length }} file(s) selected
              </p>
            }
          </div>

          <div style="display: flex; gap: 0.75rem">
            <button
              type="submit"
              class="auth-btn"
              style="width: auto"
              [disabled]="supportService.submitting()"
            >
              {{ supportService.submitting() ? 'Submitting...' : 'Submit Support Ticket' }}
            </button>
          </div>
        </form>
      </div>
    </app-account-shell>
  `,
})
export class CustomerSupportCreatePage implements OnInit {
  protected readonly supportService = inject(CustomerSupportService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);

  protected readonly subject = signal('');
  protected readonly category = signal<SupportTicketCategory>('order_issue');
  protected readonly priority = signal<SupportTicketPriority>('normal');
  protected readonly orderNumber = signal('');
  protected readonly description = signal('');
  protected readonly selectedFiles = signal<readonly File[]>([]);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'New Support Ticket | Aurelia Commerce',
      description: 'Open a new support ticket with our team.',
      canonicalPath: '/account/support/new',
      robots: 'noindex, nofollow',
    });
    const orderParam = this.route.snapshot?.queryParamMap?.get('order');
    if (orderParam) {
      this.orderNumber.set(orderParam);
    }
  }

  protected onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files).slice(0, 5) : [];
    this.selectedFiles.set(files);
  }

  protected onSubmit(): void {
    const subject = this.subject().trim();
    const description = this.description().trim();
    if (subject.length < 4 || description.length < 10) {
      this.error.set(
        'Please provide a valid subject (min 4 chars) and description (min 10 chars).',
      );
      return;
    }

    this.error.set(null);
    this.supportService
      .createTicket({
        subject,
        description,
        category: this.category(),
        priority: this.priority(),
        orderNumber: this.orderNumber().trim() || undefined,
        files: this.selectedFiles(),
      })
      .subscribe({
        next: (ticket) => {
          void this.router.navigate(['/account/support', ticket.id]);
        },
        error: (err: unknown) => {
          const body =
            err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
          this.error.set(body?.message || 'Unable to create support ticket.');
        },
      });
  }
}
