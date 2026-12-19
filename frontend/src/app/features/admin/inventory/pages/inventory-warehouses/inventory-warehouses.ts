import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { InventorySubnavComponent } from '../../components/inventory-subnav';
import type { AdminWarehouse, WarehouseStatus } from '../../models/admin-inventory.model';
import { AdminInventoryService } from '../../services/admin-inventory.service';

@Component({
  selector: 'app-admin-inventory-warehouses-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, InventorySubnavComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Inventory"
      pageTitle="Warehouse Operations"
      pageSubtitle="Configure fulfillment centers, primary warehouse routing, capacity contacts, and safe deactivation."
    >
      <app-inventory-subnav />

      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); loadWarehouses()"
            aria-label="Filter warehouses by status"
          >
            <option value="all">All Warehouses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <button
          *appHasPermission="['warehouses:create', 'inventory:manage']; mode: 'any'"
          type="button"
          class="admin-btn admin-btn--primary"
          (click)="openCreate()"
        >
          + Add Warehouse
        </button>
      </div>

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        @if (loading()) {
          <p class="admin-muted">Loading warehouses…</p>
        } @else if (warehouses().length === 0) {
          <p class="admin-muted">
            No warehouses configured yet. Add a primary fulfillment warehouse to begin tracking
            stock allocations.
          </p>
        } @else {
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Code / Name</th>
                  <th>Location</th>
                  <th>SKUs</th>
                  <th>Physical / Reserved / Available</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (w of warehouses(); track w.id) {
                  <tr>
                    <td>
                      <code>{{ w.code }}</code>
                      <div>
                        <strong>{{ w.name }}</strong>
                        @if (w.isPrimary) {
                          <span class="admin-badge admin-badge--info">Primary</span>
                        }
                      </div>
                    </td>
                    <td>{{ w.city }}, {{ w.state }} {{ w.postalCode }}</td>
                    <td>{{ w.skuCount }}</td>
                    <td>
                      {{ w.totalPhysicalStock }} / {{ w.totalReservedStock }} /
                      <strong>{{ w.totalAvailableStock }}</strong>
                    </td>
                    <td>
                      @if (w.status === 'active') {
                        <span class="admin-badge admin-badge--success">Active</span>
                      } @else {
                        <span class="admin-badge admin-badge--warning">Inactive</span>
                      }
                    </td>
                    <td>
                      <div class="admin-row-actions">
                        <button
                          *appHasPermission="['warehouses:update', 'inventory:manage']; mode: 'any'"
                          type="button"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                          (click)="openEdit(w)"
                        >
                          Edit
                        </button>
                        <button
                          *appHasPermission="
                            ['warehouses:deactivate', 'inventory:manage'];
                            mode: 'any'
                          "
                          type="button"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                          [disabled]="saving()"
                          (click)="toggleStatus(w)"
                        >
                          {{ w.status === 'active' ? 'Deactivate' : 'Activate' }}
                        </button>
                        <button
                          *appHasPermission="
                            ['warehouses:deactivate', 'inventory:manage'];
                            mode: 'any'
                          "
                          type="button"
                          class="admin-btn admin-btn--sm admin-btn--danger-ghost"
                          [disabled]="saving() || w.skuCount > 0"
                          (click)="deleteEmptyWarehouse(w)"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      @if (modalOpen()) {
        <div
          class="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Warehouse form"
        >
          <div class="admin-modal admin-modal--wide">
            <h3>{{ editing() ? 'Edit Warehouse' : 'Add Warehouse' }}</h3>
            <div class="admin-form-grid">
              <label class="admin-field">
                <span>Warehouse Name *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.name" />
              </label>
              <label class="admin-field">
                <span>Code *</span>
                <input
                  type="text"
                  class="admin-input"
                  placeholder="e.g. BLR-01"
                  [(ngModel)]="formState.code"
                />
              </label>
              <label class="admin-field">
                <span>Address Line 1 *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.addressLine1" />
              </label>
              <label class="admin-field">
                <span>City *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.city" />
              </label>
              <label class="admin-field">
                <span>State *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.state" />
              </label>
              <label class="admin-field">
                <span>Postal Code *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.postalCode" />
              </label>
              <label class="admin-field">
                <span>Contact Name</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.contactName" />
              </label>
              <label class="admin-field">
                <span>Contact Phone</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.contactPhone" />
              </label>
            </div>
            <label class="admin-checkbox-inline">
              <input type="checkbox" [(ngModel)]="formState.isPrimary" />
              <span>Set as Primary Fulfillment Warehouse</span>
            </label>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="modalOpen.set(false)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--primary"
                [disabled]="saving() || !formState.name.trim() || !formState.code.trim()"
                (click)="submit()"
              >
                {{ saving() ? 'Saving…' : 'Save Warehouse' }}
              </button>
            </div>
          </div>
        </div>
      }
    </app-admin-layout>
  `,
})
export class AdminInventoryWarehousesPage implements OnInit {
  private readonly inventoryService = inject(AdminInventoryService);

  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly statusFilter = signal<'all' | WarehouseStatus>('all');

  protected readonly modalOpen = signal(false);
  protected readonly editing = signal<AdminWarehouse | null>(null);
  protected formState = this.emptyForm();

  public ngOnInit(): void {
    this.loadWarehouses();
  }

  protected loadWarehouses(): void {
    this.loading.set(true);
    this.error.set(null);
    this.inventoryService.listWarehouses(this.statusFilter()).subscribe({
      next: (list) => {
        this.warehouses.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Failed loading warehouses.');
        this.loading.set(false);
      },
    });
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.formState = this.emptyForm();
    this.modalOpen.set(true);
  }

  protected openEdit(w: AdminWarehouse): void {
    this.editing.set(w);
    this.formState = {
      name: w.name,
      code: w.code,
      addressLine1: w.addressLine1,
      city: w.city,
      state: w.state,
      postalCode: w.postalCode,
      contactName: w.contactName,
      contactPhone: w.contactPhone,
      isPrimary: w.isPrimary,
    };
    this.modalOpen.set(true);
  }

  protected submit(): void {
    this.saving.set(true);
    this.error.set(null);
    const payload = {
      name: this.formState.name.trim(),
      code: this.formState.code.trim().toUpperCase(),
      addressLine1: this.formState.addressLine1.trim(),
      city: this.formState.city.trim(),
      state: this.formState.state.trim(),
      postalCode: this.formState.postalCode.trim(),
      contactName: this.formState.contactName.trim(),
      contactPhone: this.formState.contactPhone.trim(),
      isPrimary: this.formState.isPrimary,
    };
    const edit = this.editing();
    const request$ = edit
      ? this.inventoryService.updateWarehouse(edit.id, payload)
      : this.inventoryService.createWarehouse(payload);

    request$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.feedback.set(`Warehouse "${saved.name}" saved.`);
        this.loadWarehouses();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed saving warehouse.');
      },
    });
  }

  protected toggleStatus(w: AdminWarehouse): void {
    this.saving.set(true);
    this.error.set(null);
    const nextStatus: WarehouseStatus = w.status === 'active' ? 'inactive' : 'active';
    this.inventoryService.updateWarehouse(w.id, { status: nextStatus }).subscribe({
      next: () => {
        this.saving.set(false);
        this.feedback.set(`Warehouse "${w.name}" marked ${nextStatus}.`);
        this.loadWarehouses();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed changing warehouse status.');
      },
    });
  }

  protected deleteEmptyWarehouse(w: AdminWarehouse): void {
    this.saving.set(true);
    this.error.set(null);
    this.inventoryService.removeWarehouse(w.id, 'delete').subscribe({
      next: () => {
        this.saving.set(false);
        this.feedback.set(`Empty warehouse "${w.name}" deleted.`);
        this.loadWarehouses();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Cannot delete warehouse.');
      },
    });
  }

  private emptyForm() {
    return {
      name: '',
      code: '',
      addressLine1: '',
      city: '',
      state: '',
      postalCode: '',
      contactName: '',
      contactPhone: '',
      isPrimary: false,
    };
  }
}
