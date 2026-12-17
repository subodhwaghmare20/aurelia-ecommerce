import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { OrderFulfillmentStatus, OrderStatusHistoryEventDto } from '../../models/order.model';

interface TimelineMilestone {
  readonly key: OrderFulfillmentStatus;
  readonly label: string;
  readonly completed: boolean;
  readonly current: boolean;
  readonly occurredAt: string | null;
  readonly description: string;
}

const STANDARD_STEPS: readonly {
  readonly key: OrderFulfillmentStatus;
  readonly label: string;
}[] = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

@Component({
  selector: 'app-order-timeline',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './order-timeline.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderTimeline {
  public readonly currentStatus = input.required<OrderFulfillmentStatus>();
  public readonly history = input.required<readonly OrderStatusHistoryEventDto[]>();

  protected readonly milestones = computed<readonly TimelineMilestone[]>(() => {
    const events = this.history();
    const status = this.currentStatus();
    const byStatus = new Map<OrderFulfillmentStatus, OrderStatusHistoryEventDto>();
    for (const ev of events) {
      byStatus.set(ev.newStatus, ev);
    }

    const activeIdx = STANDARD_STEPS.findIndex((s) => s.key === status);

    return STANDARD_STEPS.map((step, index) => {
      const matchedEvent = byStatus.get(step.key);
      const isCompleted = Boolean(matchedEvent) || (activeIdx >= 0 && index <= activeIdx);
      return {
        key: step.key,
        label: step.label,
        completed: isCompleted,
        current: status === step.key,
        occurredAt: matchedEvent?.occurredAt ?? null,
        description: matchedEvent?.description ?? 'Pending upcoming fulfillment milestone',
      };
    });
  });

  protected readonly isTerminalBranch = computed(() => {
    const s = this.currentStatus();
    return (
      s === 'cancelled' ||
      s === 'cancellation_requested' ||
      s === 'returned' ||
      s === 'return_requested'
    );
  });
}
