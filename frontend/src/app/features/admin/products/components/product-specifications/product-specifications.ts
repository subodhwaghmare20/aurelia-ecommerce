import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormArray, FormGroup, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-product-specifications',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Dynamic product specifications">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">4. Technical Specifications</h3>
          <p class="admin-panel__subtitle">
            Flexible key-value specification rows tailored to this product category.
          </p>
        </div>
        <button type="button" class="admin-btn admin-btn--secondary" (click)="addRow.emit()">
          + Add Specification
        </button>
      </header>

      @if (specsArray().controls.length === 0) {
        <p class="admin-cell-sub">
          No specifications added yet. Add category-specific specs above.
        </p>
      } @else {
        <div class="admin-repeat-list">
          @for (ctrl of specGroups(); track $index; let idx = $index) {
            <div class="admin-repeat-row" [formGroup]="ctrl">
              <input
                type="text"
                formControlName="group"
                placeholder="Group (e.g. Audio)"
                aria-label="Specification group"
              />
              <input
                type="text"
                formControlName="label"
                placeholder="Spec Name (e.g. Driver Size)"
                aria-label="Specification label"
              />
              <input
                type="text"
                formControlName="value"
                placeholder="Value (e.g. 40mm Titanium)"
                aria-label="Specification value"
              />
              <div class="admin-repeat-row__actions">
                <button
                  type="button"
                  class="admin-btn admin-btn--ghost"
                  [disabled]="idx === 0"
                  (click)="moveRow.emit({ index: idx, direction: -1 })"
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--ghost"
                  [disabled]="idx === specsArray().controls.length - 1"
                  (click)="moveRow.emit({ index: idx, direction: 1 })"
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--danger-ghost"
                  (click)="removeRow.emit(idx)"
                >
                  Remove
                </button>
              </div>
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class ProductSpecificationsComponent {
  public readonly specsArray = input.required<FormArray<FormGroup>>();
  public readonly addRow = output<void>();
  public readonly removeRow = output<number>();
  public readonly moveRow = output<{ index: number; direction: -1 | 1 }>();

  protected specGroups(): FormGroup[] {
    return this.specsArray().controls;
  }
}
