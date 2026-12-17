import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { OrderFulfillmentStatus } from '../../../../orders/models/order.model';

@Component({
  selector: 'app-admin-order-status-control',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Order fulfillment workflow control">
      <h3>Fulfillment Workflow Control</h3>
      <p class="admin-muted admin-text-xs">
        Current status: <strong>{{ currentStatus() }}</strong> · Payment updates are isolated to
        verified payment workflows.
      </p>

      @if (currentStatus() === 'cancellation_requested') {
        <div class="admin-alert admin-alert--warning" role="status">
          Customer requested cancellation. Approve (restores inventory once) or reject with a
          reason.
        </div>
        <form [formGroup]="cancellationForm" class="admin-form-grid">
          <label class="admin-field" style="grid-column: 1 / -1">
            <span>Decision Reason *</span>
            <input
              type="text"
              class="admin-input"
              formControlName="reason"
              placeholder="Explain cancellation approval or rejection…"
            />
          </label>
          <div class="admin-row-actions">
            <button
              type="button"
              class="admin-btn admin-btn--danger"
              [disabled]="saving() || cancellationForm.invalid"
              (click)="emitCancellationDecision('approve')"
            >
              Approve Cancellation
            </button>
            <button
              type="button"
              class="admin-btn admin-btn--secondary"
              [disabled]="saving() || cancellationForm.invalid"
              (click)="emitCancellationDecision('reject')"
            >
              Reject &amp; Keep Confirmed
            </button>
          </div>
        </form>
      }

      @if (allowedNextStatuses().length === 0) {
        <p class="admin-muted">
          No forward fulfillment transitions remain for "{{ currentStatus() }}".
        </p>
      } @else {
        <form [formGroup]="statusForm" (ngSubmit)="requestConfirm()" class="admin-form-grid">
          <label class="admin-field">
            <span>Next Status *</span>
            <select class="admin-select" formControlName="nextStatus">
              <option value="">-- Select Next Status --</option>
              @for (st of allowedNextStatuses(); track st) {
                <option [value]="st">{{ st }}</option>
              }
            </select>
          </label>

          <label class="admin-field">
            <span>Operational Reason / Note</span>
            <input
              type="text"
              class="admin-input"
              formControlName="reason"
              placeholder="Required for cancellation/return transitions…"
            />
          </label>

          <div class="admin-field admin-field--end">
            <button
              type="submit"
              class="admin-btn admin-btn--primary"
              [disabled]="saving() || statusForm.invalid"
            >
              {{ saving() ? 'Updating…' : 'Update Order Status' }}
            </button>
          </div>
        </form>
      }

      @if (pendingStatus(); as pending) {
        <div
          class="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm status transition"
        >
          <div class="admin-modal">
            <h3>Confirm Order Transition</h3>
            <p class="admin-muted">
              Transition order from <strong>{{ currentStatus() }}</strong> to
              <strong>{{ pending }}</strong>?
            </p>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="pendingStatus.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--primary"
                [disabled]="saving()"
                (click)="confirmTransition()"
              >
                Confirm Update
              </button>
            </div>
          </div>
        </div>
      }
    </section>
  `,
})
export class AdminOrderStatusControlComponent {
  private readonly fb = inject(FormBuilder);

  public readonly currentStatus = input.required<OrderFulfillmentStatus>();
  public readonly allowedNextStatuses = input.required<readonly OrderFulfillmentStatus[]>();
  public readonly saving = input<boolean>(false);

  public readonly statusSubmitted = output<{
    readonly nextStatus: OrderFulfillmentStatus;
    readonly reason: string;
  }>();
  public readonly cancellationDecided = output<{
    readonly decision: 'approve' | 'reject';
    readonly reason: string;
  }>();

  protected readonly pendingStatus = signal<OrderFulfillmentStatus | null>(null);

  protected readonly statusForm = this.fb.nonNullable.group({
    nextStatus: ['', Validators.required],
    reason: [''],
  });

  protected readonly cancellationForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
  });

  protected requestConfirm(): void {
    if (this.statusForm.invalid) return;
    const raw = this.statusForm.getRawValue().nextStatus as OrderFulfillmentStatus;
    this.pendingStatus.set(raw);
  }

  protected confirmTransition(): void {
    const nextStatus = this.pendingStatus();
    if (!nextStatus) return;
    const reason = this.statusForm.getRawValue().reason.trim();
    this.pendingStatus.set(null);
    this.statusSubmitted.emit({ nextStatus, reason });
    this.statusForm.reset({ nextStatus: '', reason: '' });
  }

  protected emitCancellationDecision(decision: 'approve' | 'reject'): void {
    if (this.cancellationForm.invalid) return;
    const reason = this.cancellationForm.getRawValue().reason.trim();
    this.cancellationDecided.emit({ decision, reason });
    this.cancellationForm.reset({ reason: '' });
  }
}
