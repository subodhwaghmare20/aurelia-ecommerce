import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AdminOrderListItem } from '../../models/admin-orders.model';

@Component({
  selector: 'app-admin-order-table',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (orders().length === 0) {
      <p class="admin-muted">No orders match your current filters.</p>
    } @else {
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              @if (selectable()) {
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible orders"
                    [checked]="allSelected()"
                    (change)="toggleAllRequested.emit()"
                  />
                </th>
              }
              <th>Order #</th>
              <th>Date</th>
              <th>Customer</th>
              @if (showPhone()) {
                <th>Phone</th>
              }
              <th>Products</th>
              <th>Total</th>
              <th>Payment</th>
              <th>Fulfillment</th>
              <th>Shipping</th>
              <th>Warehouse / Manager</th>
              <th>Updated</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            @for (order of orders(); track order.id) {
              <tr>
                @if (selectable()) {
                  <td>
                    <input
                      type="checkbox"
                      [attr.aria-label]="'Select ' + order.orderNumber"
                      [checked]="selectedIds().has(order.id)"
                      (change)="toggleRowRequested.emit(order.id)"
                    />
                  </td>
                }
                <td>
                  <a [routerLink]="['/admin/orders', order.id]" class="admin-link-strong">
                    <code>{{ order.orderNumber }}</code>
                  </a>
                </td>
                <td class="admin-text-xs">{{ order.createdAt | date: 'mediumDate' }}</td>
                <td>
                  <strong>{{ order.customerName }}</strong>
                  <div class="admin-muted admin-text-xs">{{ order.customerEmail }}</div>
                </td>
                @if (showPhone()) {
                  <td class="admin-text-xs">{{ order.customerPhone || '—' }}</td>
                }
                <td>{{ order.itemCount }} ({{ order.totalUnits }}u)</td>
                <td>
                  <strong>{{
                    order.grandTotal | currency: order.currency : 'symbol' : '1.0-2'
                  }}</strong>
                </td>
                <td>
                  <span class="admin-badge">{{ order.paymentStatus }}</span>
                  @if (order.paymentMethod) {
                    <div class="admin-muted admin-text-xs">{{ order.paymentMethod }}</div>
                  }
                </td>
                <td>
                  <span
                    class="admin-badge"
                    [class.admin-badge--success]="order.fulfillmentStatus === 'delivered'"
                    [class.admin-badge--warning]="
                      order.fulfillmentStatus === 'pending_confirmation' ||
                      order.fulfillmentStatus === 'cancellation_requested'
                    "
                    [class.admin-badge--danger]="order.fulfillmentStatus === 'cancelled'"
                    [class.admin-badge--info]="
                      order.fulfillmentStatus === 'shipped' ||
                      order.fulfillmentStatus === 'out_for_delivery'
                    "
                  >
                    {{ order.fulfillmentStatus }}
                  </span>
                </td>
                <td class="admin-text-xs">{{ order.shippingMethod }}</td>
                <td class="admin-text-xs">
                  <div>
                    {{
                      order.warehouseCode
                        ? order.warehouseName + ' (' + order.warehouseCode + ')'
                        : 'Unassigned'
                    }}
                  </div>
                  @if (order.assignedToName) {
                    <div class="admin-muted">Mgr: {{ order.assignedToName }}</div>
                  }
                </td>
                <td class="admin-text-xs">{{ order.updatedAt | date: 'short' }}</td>
                <td>
                  <a
                    [routerLink]="['/admin/orders', order.id]"
                    class="admin-btn admin-btn--sm admin-btn--secondary"
                  >
                    Manage
                  </a>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
})
export class AdminOrderTableComponent {
  public readonly orders = input.required<readonly AdminOrderListItem[]>();
  public readonly showPhone = input<boolean>(false);
  public readonly selectable = input<boolean>(false);
  public readonly selectedIds = input<ReadonlySet<string>>(new Set());
  public readonly allSelected = input<boolean>(false);

  public readonly toggleRowRequested = output<string>();
  public readonly toggleAllRequested = output<void>();
}
