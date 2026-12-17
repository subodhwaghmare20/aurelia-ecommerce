import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ShipmentStatus } from '../../models/admin-shipments.model';

const TRANSITIONS: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  pending: ['ready_to_ship', 'packed', 'shipped', 'cancelled'],
  ready_to_ship: ['packed', 'shipped', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['in_transit', 'out_for_delivery', 'delivered', 'delivery_failed'],
  in_transit: ['out_for_delivery', 'delivered', 'delivery_failed', 'returned_to_sender'],
  out_for_delivery: ['delivered', 'delivery_failed', 'returned_to_sender'],
  delivered: ['returned_to_sender'],
  delivery_failed: ['out_for_delivery', 'in_transit', 'delivered', 'returned_to_sender'],
  returned_to_sender: [],
  cancelled: [],
};

@Component({
  selector: 'app-admin-shipment-status',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Shipment status controls">
      <h3>Shipment Lifecycle</h3>
      <p class="admin-muted admin-text-xs">
        Current status: <strong>{{ currentStatus() }}</strong>
      </p>

      @if (allowedNext().length === 0) {
        <p class="admin-muted">Shipment has reached terminal state "{{ currentStatus() }}".</p>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" class="admin-form-grid">
          <label class="admin-field">
            <span>Next Shipment Status *</span>
            <select class="admin-select" formControlName="status">
              <option value="">-- Select Next Status --</option>
              @for (s of allowedNext(); track s) {
                <option [value]="s">{{ s }}</option>
              }
            </select>
          </label>
          <label class="admin-field">
            <span>Location (optional)</span>
            <input
              type="text"
              class="admin-input"
              formControlName="location"
              placeholder="City / Hub"
            />
          </label>
          <label class="admin-field">
            <span>Reason / Update Note</span>
            <input
              type="text"
              class="admin-input"
              formControlName="reason"
              placeholder="Required for failed/cancel/return"
            />
          </label>
          <div class="admin-field admin-field--end">
            <button
              type="submit"
              class="admin-btn admin-btn--primary"
              [disabled]="saving() || form.invalid"
            >
              Update Shipment Status
            </button>
          </div>
        </form>
      }
    </section>
  `,
})
export class AdminShipmentStatusComponent {
  private readonly fb = inject(FormBuilder);

  public readonly currentStatus = input.required<ShipmentStatus>();
  public readonly saving = input<boolean>(false);
  public readonly statusChanged = output<{
    readonly status: ShipmentStatus;
    readonly reason: string;
    readonly location: string;
  }>();

  protected readonly allowedNext = computed(() => TRANSITIONS[this.currentStatus()] ?? []);

  protected readonly form = this.fb.nonNullable.group({
    status: ['', Validators.required],
    location: [''],
    reason: [''],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    this.statusChanged.emit({
      status: raw.status as ShipmentStatus,
      reason: raw.reason.trim(),
      location: raw.location.trim(),
    });
    this.form.reset({ status: '', location: '', reason: '' });
  }
}
