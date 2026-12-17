import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { OrderInternalNote, OrderNoteCategory } from '../../models/admin-orders.model';

@Component({
  selector: 'app-admin-order-notes',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Staff-only internal notes">
      <h3>Internal Staff Notes (Never Visible to Customers)</h3>

      <form
        [formGroup]="noteForm"
        (ngSubmit)="submit()"
        class="admin-form-grid"
        style="margin-bottom: 1rem"
      >
        <label class="admin-field">
          <span>Category</span>
          <select class="admin-select" formControlName="category">
            <option value="general">General</option>
            <option value="processing">Processing Instructions</option>
            <option value="packing">Packing Note</option>
            <option value="customer_communication">Customer Communication</option>
            <option value="exception">Exception / Escalation</option>
          </select>
        </label>

        <label class="admin-field" style="grid-column: span 2">
          <span>Internal Note *</span>
          <input
            type="text"
            class="admin-input"
            formControlName="content"
            placeholder="Record packing instructions, escalation context, or call log…"
          />
        </label>

        <div class="admin-field admin-field--end">
          <button
            type="submit"
            class="admin-btn admin-btn--primary"
            [disabled]="saving() || noteForm.invalid"
          >
            Add Internal Note
          </button>
        </div>
      </form>

      @if (notes().length === 0) {
        <p class="admin-muted">No internal notes recorded for this order yet.</p>
      } @else {
        <ul class="admin-note-list">
          @for (n of notes(); track n.id) {
            <li class="admin-note-item">
              <div class="admin-note-item__meta">
                <span class="admin-badge">{{ n.category }}</span>
                <strong>{{ n.createdByName }}</strong>
                <span class="admin-muted"
                  >({{ n.createdByRole }}) · {{ n.createdAt | date: 'medium' }}</span
                >
              </div>
              <p class="admin-note-item__body">{{ n.content }}</p>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class AdminOrderNotesComponent {
  private readonly fb = inject(FormBuilder);

  public readonly notes = input.required<readonly OrderInternalNote[]>();
  public readonly saving = input<boolean>(false);
  public readonly noteAdded = output<{
    readonly category: OrderNoteCategory;
    readonly content: string;
  }>();

  protected readonly noteForm = this.fb.nonNullable.group({
    category: ['general' as OrderNoteCategory],
    content: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(1000)]],
  });

  protected submit(): void {
    if (this.noteForm.invalid) return;
    const raw = this.noteForm.getRawValue();
    this.noteAdded.emit({ category: raw.category, content: raw.content.trim() });
    this.noteForm.reset({ category: 'general', content: '' });
  }
}
