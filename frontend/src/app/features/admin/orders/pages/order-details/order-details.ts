import { CurrencyPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import { AdminInventoryService } from '../../../inventory/services/admin-inventory.service';
import type { OrderFulfillmentStatus } from '../../../../orders/models/order.model';
import { AdminOrderAssignmentComponent } from '../../components/order-assignment/order-assignment';
import { AdminOrderItemsComponent } from '../../components/order-items/order-items';
import { AdminOrderNotesComponent } from '../../components/order-notes/order-notes';
import { AdminOrderStatusControlComponent } from '../../components/order-status-control/order-status-control';
import { AdminOrderTimelineComponent } from '../../components/order-timeline/order-timeline';
import type {
  AdminOrderDetail,
  AdminOrderManagerOption,
  OrderInternalNote,
  OrderNoteCategory,
} from '../../models/admin-orders.model';
import { AdminOrdersService } from '../../services/admin-orders.service';

@Component({
  selector: 'app-admin-order-details-page',
  standalone: true,
  imports: [
    RouterLink,
    CurrencyPipe,
    DatePipe,
    AdminLayoutComponent,
    HasPermissionDirective,
    AdminOrderStatusControlComponent,
    AdminOrderAssignmentComponent,
    AdminOrderItemsComponent,
    AdminOrderNotesComponent,
    AdminOrderTimelineComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Orders"
      pageTitle="Order Details & Fulfillment"
      pageSubtitle="Complete historical purchase snapshot, payment state, warehouse allocation, shipments, and audit timeline."
    >
      <div class="admin-toolbar">
        <a routerLink="/admin/orders" class="admin-btn admin-btn--secondary">← Back to Orders</a>

        @if (detail(); as d) {
          <div class="admin-row-actions">
            @if (hasRemainingToShip()) {
              <a
                *appHasPermission="['shipments.create', 'shipments:manage']; mode: 'any'"
                routerLink="/admin/shipments/create"
                [queryParams]="{ orderId: d.order.id }"
                class="admin-btn admin-btn--primary"
              >
                + Create Shipment
              </a>
            }
          </div>
        }
      </div>

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (loading() && !detail()) {
        <section class="admin-panel"><p class="admin-muted">Loading order details…</p></section>
      } @else if (detail(); as d) {
        <section class="admin-panel">
          <div class="admin-toolbar" style="margin-bottom: 0">
            <div>
              <h2 style="margin: 0">
                Order <code>{{ d.order.orderNumber }}</code>
              </h2>
              <p class="admin-muted admin-text-xs">
                Placed {{ d.order.createdAt | date: 'medium' }} · Source: {{ d.order.source }} ·
                Ref: {{ d.order.checkoutReference }}
              </p>
            </div>
            <div class="admin-row-actions">
              <span class="admin-badge">{{ d.order.fulfillmentStatus }}</span>
              <span class="admin-badge admin-badge--info"
                >Payment: {{ d.order.payment.status }}</span
              >
            </div>
          </div>
        </section>

        <div class="admin-two-col">
          <section class="admin-panel">
            <h3>Customer Information</h3>
            <p>
              <strong>{{ d.customer.name }}</strong>
            </p>
            <p class="admin-muted">Email: {{ d.customer.email }}</p>
            <p class="admin-muted">Phone: {{ d.customer.phone || '[Restricted]' }}</p>
            <p class="admin-muted admin-text-xs">
              Account ID: <code>{{ d.customer.id }}</code>
            </p>
          </section>

          <section class="admin-panel">
            <h3>Payment &amp; Financial Summary</h3>
            <p>
              Method: <strong>{{ d.order.payment.method || d.order.payment.provider }}</strong> ·
              Ref: <code>{{ d.order.payment.paymentReference }}</code>
            </p>
            @if (d.order.payment.providerPaymentId) {
              <p class="admin-muted admin-text-xs">
                Provider ID: <code>{{ d.order.payment.providerPaymentId }}</code>
              </p>
            }
            <div class="admin-fin-grid">
              <span
                >Subtotal:
                {{ d.financialSummary.subtotal | currency: d.financialSummary.currency }}</span
              >
              <span
                >Discounts:
                {{ d.financialSummary.itemDiscounts | currency: d.financialSummary.currency }}</span
              >
              <span
                >Shipping:
                {{
                  d.financialSummary.shippingCharges | currency: d.financialSummary.currency
                }}</span
              >
              <span
                >Tax:
                {{ d.financialSummary.taxAmount | currency: d.financialSummary.currency }}</span
              >
              <strong
                >Total:
                {{ d.financialSummary.grandTotal | currency: d.financialSummary.currency }}</strong
              >
              <span
                >Paid:
                {{ d.financialSummary.amountPaid | currency: d.financialSummary.currency }}</span
              >
              <span
                >Refunded:
                {{
                  d.financialSummary.amountRefunded | currency: d.financialSummary.currency
                }}</span
              >
              @if (d.financialSummary.outstandingAmount > 0) {
                <span class="admin-text-err"
                  >Outstanding:
                  {{
                    d.financialSummary.outstandingAmount | currency: d.financialSummary.currency
                  }}</span
                >
              }
            </div>
          </section>
        </div>

        <div class="admin-two-col">
          <section class="admin-panel">
            <h3>Shipping Address Snapshot</h3>
            <p>
              <strong>{{ d.order.shippingAddress.fullName }}</strong> ({{
                d.order.shippingAddress.addressType
              }})
            </p>
            <p>
              {{ d.order.shippingAddress.addressLine1 }} {{ d.order.shippingAddress.addressLine2 }}
            </p>
            <p>
              {{ d.order.shippingAddress.city }}, {{ d.order.shippingAddress.state }}
              {{ d.order.shippingAddress.postalCode }}
            </p>
            <p class="admin-muted">
              {{ d.order.shippingAddress.country }} · Phone: {{ d.order.shippingAddress.mobile }}
            </p>
          </section>

          <section class="admin-panel">
            <h3>Billing Address Snapshot</h3>
            <p>
              <strong>{{ d.order.billingAddress.fullName }}</strong>
            </p>
            <p>
              {{ d.order.billingAddress.addressLine1 }} {{ d.order.billingAddress.addressLine2 }}
            </p>
            <p>
              {{ d.order.billingAddress.city }}, {{ d.order.billingAddress.state }}
              {{ d.order.billingAddress.postalCode }}
            </p>
            <p class="admin-muted">{{ d.order.billingAddress.country }}</p>
          </section>
        </div>

        <app-admin-order-status-control
          *appHasPermission="['orders.admin.update', 'orders:update', 'orders:manage']; mode: 'any'"
          [currentStatus]="d.order.fulfillmentStatus"
          [allowedNextStatuses]="d.allowedNextStatuses"
          [saving]="saving()"
          (statusSubmitted)="onUpdateStatus($event)"
          (cancellationDecided)="onCancellationDecision($event)"
        />

        <app-admin-order-assignment
          [managers]="managers()"
          [warehouses]="warehouses()"
          [currentManagerId]="d.assignment.assignedToId"
          [currentManagerName]="d.assignment.assignedToName"
          [currentWarehouseLabel]="
            d.warehouse.code ? d.warehouse.name + ' (' + d.warehouse.code + ')' : null
          "
          [saving]="saving()"
          (managerAssigned)="onAssignManager($event)"
          (warehouseAssigned)="onAssignWarehouse($event)"
        />

        <app-admin-order-items
          [items]="d.order.items"
          [allocations]="d.shippableItems"
          [currency]="d.financialSummary.currency"
        />

        <section class="admin-panel" aria-label="Order shipments summary">
          <div class="admin-toolbar" style="margin-bottom: 0.75rem">
            <h3 style="margin: 0">Shipments ({{ d.shipments.length }})</h3>
            @if (hasRemainingToShip()) {
              <a
                *appHasPermission="['shipments.create', 'shipments:manage']; mode: 'any'"
                routerLink="/admin/shipments/create"
                [queryParams]="{ orderId: d.order.id }"
                class="admin-btn admin-btn--sm admin-btn--primary"
              >
                + Dispatch Shipment
              </a>
            }
          </div>
          @if (d.shipments.length === 0) {
            <p class="admin-muted">No shipments created for this order yet.</p>
          } @else {
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Shipment #</th>
                    <th>Carrier / Tracking</th>
                    <th>Warehouse</th>
                    <th>Units</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of d.shipments; track s.id) {
                    <tr>
                      <td>
                        <code>{{ s.shipmentNumber }}</code>
                      </td>
                      <td>
                        {{ s.carrierName }}
                        @if (s.trackingNumber) {
                          <div class="admin-muted admin-text-xs">
                            Tracking: {{ s.trackingNumber }}
                          </div>
                        }
                      </td>
                      <td>{{ s.warehouseCode }}</td>
                      <td>{{ s.totalUnits }}</td>
                      <td>
                        <span class="admin-badge">{{ s.status }}</span>
                      </td>
                      <td>
                        <a
                          [routerLink]="['/admin/shipments', s.id]"
                          class="admin-btn admin-btn--sm admin-btn--secondary"
                        >
                          View Shipment
                        </a>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <app-admin-order-notes
          *appHasPermission="
            ['orders.admin.notes', 'orders.admin.read', 'orders:manage'];
            mode: 'any'
          "
          [notes]="notes()"
          [saving]="saving()"
          (noteAdded)="onAddNote($event)"
        />

        <app-admin-order-timeline [history]="d.order.statusHistory" />
      }
    </app-admin-layout>
  `,
})
export class AdminOrderDetailsPage implements OnInit {
  private readonly ordersService = inject(AdminOrdersService);
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly route = inject(ActivatedRoute);

  protected readonly detail = signal<AdminOrderDetail | null>(null);
  protected readonly notes = signal<readonly OrderInternalNote[]>([]);
  protected readonly managers = signal<readonly AdminOrderManagerOption[]>([]);
  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);

  protected readonly hasRemainingToShip = computed(() => {
    const d = this.detail();
    if (!d) return false;
    const eligible = ['confirmed', 'processing', 'packed', 'shipped'].includes(
      d.order.fulfillmentStatus,
    );
    return eligible && d.shippableItems.some((item) => item.remainingQuantity > 0);
  });

  public ngOnInit(): void {
    const orderId = this.route.snapshot.paramMap.get('orderId') ?? '';
    if (!orderId) return;

    this.loadDetail(orderId);
    this.loadNotes(orderId);
    this.ordersService.listManagers().subscribe({
      next: (list) => this.managers.set(list),
      error: () => undefined,
    });
    this.inventoryService.listWarehouses('active').subscribe({
      next: (list) => this.warehouses.set(list),
      error: () => undefined,
    });
  }

  protected loadDetail(orderId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.ordersService.getOrderDetail(orderId).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Failed loading order details.');
        this.loading.set(false);
      },
    });
  }

  protected loadNotes(orderId: string): void {
    this.ordersService.listNotes(orderId).subscribe({
      next: (res) => this.notes.set(res.notes),
      error: () => undefined,
    });
  }

  protected onUpdateStatus(event: {
    readonly nextStatus: OrderFulfillmentStatus;
    readonly reason: string;
  }): void {
    const orderId = this.detail()?.order.id;
    if (!orderId) return;
    this.saving.set(true);
    this.error.set(null);
    this.feedback.set(null);
    this.ordersService.updateOrderStatus(orderId, event).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.saving.set(false);
        this.feedback.set(`Order status updated to ${res.order.fulfillmentStatus}.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Status update rejected.');
      },
    });
  }

  protected onCancellationDecision(event: {
    readonly decision: 'approve' | 'reject';
    readonly reason: string;
  }): void {
    const orderId = this.detail()?.order.id;
    if (!orderId) return;
    this.saving.set(true);
    this.error.set(null);
    this.ordersService.processCancellationDecision(orderId, event).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.saving.set(false);
        this.feedback.set(`Cancellation request ${event.decision}d.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed processing cancellation request.');
      },
    });
  }

  protected onAssignManager(assignedToUserId: string | null): void {
    const orderId = this.detail()?.order.id;
    if (!orderId) return;
    this.saving.set(true);
    this.error.set(null);
    this.ordersService.assignOrder(orderId, assignedToUserId).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.saving.set(false);
        this.feedback.set('Order manager assignment updated.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed assigning order manager.');
      },
    });
  }

  protected onAssignWarehouse(warehouseId: string): void {
    const orderId = this.detail()?.order.id;
    if (!orderId) return;
    this.saving.set(true);
    this.error.set(null);
    this.ordersService.assignWarehouse(orderId, warehouseId).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.saving.set(false);
        this.feedback.set('Fulfillment warehouse assigned.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed assigning fulfillment warehouse.');
      },
    });
  }

  protected onAddNote(event: {
    readonly category: OrderNoteCategory;
    readonly content: string;
  }): void {
    const orderId = this.detail()?.order.id;
    if (!orderId) return;
    this.saving.set(true);
    this.error.set(null);
    this.ordersService.addNote(orderId, event).subscribe({
      next: (note) => {
        this.notes.set([note, ...this.notes()]);
        this.saving.set(false);
        this.feedback.set('Internal note saved.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed adding internal note.');
      },
    });
  }
}
