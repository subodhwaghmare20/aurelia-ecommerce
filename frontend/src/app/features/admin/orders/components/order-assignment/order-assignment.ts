import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import type { AdminOrderManagerOption } from '../../models/admin-orders.model';

@Component({
  selector: 'app-admin-order-assignment',
  standalone: true,
  imports: [ReactiveFormsModule, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Order assignment and fulfillment warehouse">
      <h3>Operations Assignment</h3>
      <div class="admin-form-grid">
        <form
          *appHasPermission="['orders.admin.assign', 'orders:manage']; mode: 'any'"
          [formGroup]="managerForm"
          (ngSubmit)="submitManager()"
          class="admin-field"
        >
          <span>Assigned Order Manager (Current: {{ currentManagerName() || 'Unassigned' }})</span>
          <div class="admin-row-actions">
            <select class="admin-select" formControlName="assignedToUserId">
              <option value="">-- Unassigned --</option>
              @for (m of managers(); track m.id) {
                <option [value]="m.id">{{ m.name }} ({{ m.email }})</option>
              }
            </select>
            <button type="submit" class="admin-btn admin-btn--secondary" [disabled]="saving()">
              Save Assignee
            </button>
          </div>
        </form>

        <form
          *appHasPermission="['orders.admin.update', 'orders:manage']; mode: 'any'"
          [formGroup]="warehouseForm"
          (ngSubmit)="submitWarehouse()"
          class="admin-field"
        >
          <span
            >Fulfillment Warehouse (Current: {{ currentWarehouseLabel() || 'Unassigned' }})</span
          >
          <div class="admin-row-actions">
            <select class="admin-select" formControlName="warehouseId">
              <option value="">-- Select Active Warehouse --</option>
              @for (w of warehouses(); track w.id) {
                <option [value]="w.id">{{ w.name }} ({{ w.code }})</option>
              }
            </select>
            <button
              type="submit"
              class="admin-btn admin-btn--secondary"
              [disabled]="saving() || !warehouseForm.getRawValue().warehouseId"
            >
              Assign Hub
            </button>
          </div>
        </form>
      </div>
    </section>
  `,
})
export class AdminOrderAssignmentComponent {
  private readonly fb = inject(FormBuilder);

  public readonly managers = input<readonly AdminOrderManagerOption[]>([]);
  public readonly warehouses = input<readonly AdminWarehouse[]>([]);
  public readonly currentManagerId = input<string | null>(null);
  public readonly currentManagerName = input<string | null>(null);
  public readonly currentWarehouseLabel = input<string | null>(null);
  public readonly saving = input<boolean>(false);

  public readonly managerAssigned = output<string | null>();
  public readonly warehouseAssigned = output<string>();

  protected readonly managerForm = this.fb.nonNullable.group({
    assignedToUserId: [''],
  });

  protected readonly warehouseForm = this.fb.nonNullable.group({
    warehouseId: [''],
  });

  protected submitManager(): void {
    const val = this.managerForm.getRawValue().assignedToUserId.trim();
    this.managerAssigned.emit(val || null);
  }

  protected submitWarehouse(): void {
    const val = this.warehouseForm.getRawValue().warehouseId.trim();
    if (val) {
      this.warehouseAssigned.emit(val);
    }
  }
}
