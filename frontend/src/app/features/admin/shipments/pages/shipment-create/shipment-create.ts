import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import type { AdminWarehouse } from '../../../inventory/models/admin-inventory.model';
import { AdminInventoryService } from '../../../inventory/services/admin-inventory.service';
import type {
  AdminOrderDetail,
  AdminOrderListItem,
} from '../../../orders/models/admin-orders.model';
import { AdminOrdersService } from '../../../orders/services/admin-orders.service';
import { AdminShipmentFormComponent } from '../../components/shipment-form/shipment-form';
import type { CarrierProviderSummary } from '../../models/admin-shipments.model';
import { AdminShipmentsService } from '../../services/admin-shipments.service';

@Component({
  selector: 'app-admin-shipment-create-page',
  standalone: true,
  imports: [FormsModule, RouterLink, AdminLayoutComponent, AdminShipmentFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Shipments"
      pageTitle="Create Shipment"
      pageSubtitle="Allocate unshipped order items to an active warehouse and carrier dispatch."
    >
      <div class="admin-toolbar">
        <a routerLink="/admin/shipments" class="admin-btn admin-btn--secondary"
          >← Back to Shipments</a
        >
      </div>

      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <section class="admin-panel">
        <label class="admin-field">
          <span>Select Eligible Order *</span>
          <select
            class="admin-select"
            [ngModel]="selectedOrderId()"
            (ngModelChange)="onOrderSelected($event)"
          >
            <option value="">-- Choose an Order to Ship --</option>
            @for (o of eligibleOrders(); track o.id) {
              <option [value]="o.id">
                {{ o.orderNumber }} — {{ o.customerName }} ({{ o.fulfillmentStatus }} ·
                {{ o.totalUnits }} units)
              </option>
            }
          </select>
        </label>
      </section>

      @if (orderDetail(); as d) {
        @if (d.shippableItems.length === 0) {
          <div class="admin-alert admin-alert--warning">No items found for shipment.</div>
        } @else {
          <app-admin-shipment-form
            [orderId]="d.order.id"
            [shippableItems]="d.shippableItems"
            [warehouses]="warehouses()"
            [carriers]="carriers()"
            [defaultWarehouseId]="d.warehouse.id"
            [submitting]="submitting()"
            (submitted)="onCreateShipment($event)"
          />
        }
      }
    </app-admin-layout>
  `,
})
export class AdminShipmentCreatePage implements OnInit {
  private readonly ordersService = inject(AdminOrdersService);
  private readonly shipmentsService = inject(AdminShipmentsService);
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly eligibleOrders = signal<readonly AdminOrderListItem[]>([]);
  protected readonly selectedOrderId = signal('');
  protected readonly orderDetail = signal<AdminOrderDetail | null>(null);
  protected readonly warehouses = signal<readonly AdminWarehouse[]>([]);
  protected readonly carriers = signal<readonly CarrierProviderSummary[]>([]);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const preOrderId = this.route.snapshot.queryParamMap.get('orderId') ?? '';
    this.ordersService.listOrders({ limit: 50 }).subscribe({
      next: (res) => {
        const filtered = res.orders.filter((o) =>
          ['confirmed', 'processing', 'packed', 'shipped'].includes(o.fulfillmentStatus),
        );
        this.eligibleOrders.set(filtered);
        if (preOrderId) {
          this.onOrderSelected(preOrderId);
        }
      },
    });
    this.inventoryService.listWarehouses('active').subscribe({
      next: (list) => this.warehouses.set(list),
    });
    this.shipmentsService.listCarriers().subscribe({
      next: (list) => this.carriers.set(list),
    });
  }

  protected onOrderSelected(orderId: string): void {
    this.selectedOrderId.set(orderId);
    this.orderDetail.set(null);
    if (!orderId) return;
    this.ordersService.getOrderDetail(orderId).subscribe({
      next: (d) => this.orderDetail.set(d),
      error: (err) => this.error.set(err?.error?.message ?? 'Failed loading order.'),
    });
  }

  protected onCreateShipment(event: {
    readonly warehouseId: string;
    readonly carrierCode: string;
    readonly carrierName: string;
    readonly carrierService: string;
    readonly trackingNumber: string | null;
    readonly trackingUrl: string | null;
    readonly items: readonly { readonly orderItemId: string; readonly quantity: number }[];
    readonly packageCount: number;
    readonly packageWeightGrams: number | null;
    readonly shippingCostPaise: number | null;
    readonly shippingReference: string;
    readonly notes: string;
    readonly estimatedDeliveryAt: string | null;
    readonly initialStatus: 'pending' | 'ready_to_ship' | 'packed' | 'shipped';
  }): void {
    const orderId = this.selectedOrderId();
    if (!orderId) return;
    this.submitting.set(true);
    this.error.set(null);
    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ?? `shp-${Date.now()}-${Math.random()}`;

    this.shipmentsService
      .createShipment({
        orderId,
        ...event,
        idempotencyKey,
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          void this.router.navigate(['/admin/shipments', res.shipment.id]);
        },
        error: (err) => {
          this.submitting.set(false);
          this.error.set(err?.error?.message ?? 'Failed creating shipment.');
        },
      });
  }
}
