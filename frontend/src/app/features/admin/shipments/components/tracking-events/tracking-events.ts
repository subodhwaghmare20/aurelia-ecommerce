import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ShipmentTrackingEventCode } from '../../models/admin-shipments.model';

@Component({
  selector: 'app-admin-tracking-events-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Append manual tracking checkpoint">
      <h3>Add Manual Tracking Update</h3>
      <p class="admin-muted admin-text-xs">
        Manual updates are permanently logged and tagged as administrator-entered (distinct from
        live carrier webhooks).
      </p>
      <form [formGroup]="form" (ngSubmit)="submit()" class="admin-form-grid">
        <label class="admin-field">
          <span>Checkpoint *</span>
          <select class="admin-select" formControlName="eventCode">
            <option value="pickup_scheduled">pickup_scheduled</option>
            <option value="picked_up">picked_up</option>
            <option value="in_transit">in_transit</option>
            <option value="arrived_at_facility">arrived_at_facility</option>
            <option value="out_for_delivery">out_for_delivery</option>
            <option value="delivery_attempted">delivery_attempted</option>
            <option value="delivered">delivered</option>
            <option value="delivery_failed">delivery_failed</option>
            <option value="returned_to_sender">returned_to_sender</option>
          </select>
        </label>

        <label class="admin-field">
          <span>Location</span>
          <input
            type="text"
            class="admin-input"
            formControlName="location"
            placeholder="Facility or city"
          />
        </label>

        <label class="admin-field" style="grid-column: span 2">
          <span>Description *</span>
          <input
            type="text"
            class="admin-input"
            formControlName="description"
            placeholder="Arrived at Mumbai sorting hub…"
          />
        </label>

        <div class="admin-field admin-field--end">
          <button
            type="submit"
            class="admin-btn admin-btn--primary"
            [disabled]="saving() || form.invalid"
          >
            Append Tracking Event
          </button>
        </div>
      </form>
    </section>
  `,
})
export class AdminTrackingEventsComponent {
  private readonly fb = inject(FormBuilder);

  public readonly saving = input<boolean>(false);
  public readonly eventSubmitted = output<{
    readonly eventCode: ShipmentTrackingEventCode;
    readonly description: string;
    readonly location: string;
  }>();

  protected readonly form = this.fb.nonNullable.group({
    eventCode: ['in_transit' as ShipmentTrackingEventCode, Validators.required],
    location: [''],
    description: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(300)]],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    this.eventSubmitted.emit({
      eventCode: raw.eventCode,
      description: raw.description.trim(),
      location: raw.location.trim(),
    });
    this.form.patchValue({ location: '', description: '' });
  }
}
