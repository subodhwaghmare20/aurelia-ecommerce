import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { OrderFulfillmentStatus } from '../../models/order.model';

const FULFILLMENT_LABELS: Readonly<Record<OrderFulfillmentStatus, string>> = {
  pending_confirmation: 'Pending Confirmation',
  confirmed: 'Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancellation_requested: 'Cancellation Requested',
  cancelled: 'Cancelled',
  return_requested: 'Return Requested',
  returned: 'Returned',
};

@Component({
  selector: 'app-order-status-badge',
  standalone: true,
  templateUrl: './order-status-badge.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderStatusBadge {
  public readonly status = input.required<OrderFulfillmentStatus>();

  protected readonly label = computed(() => FULFILLMENT_LABELS[this.status()] ?? this.status());

  protected readonly toneClass = computed(() => {
    const s = this.status();
    if (s === 'delivered') {
      return 'ord-badge--success';
    }
    if (s === 'cancelled' || s === 'returned') {
      return 'ord-badge--danger';
    }
    if (
      s === 'cancellation_requested' ||
      s === 'return_requested' ||
      s === 'pending_confirmation'
    ) {
      return 'ord-badge--warning';
    }
    return 'ord-badge--info';
  });
}
