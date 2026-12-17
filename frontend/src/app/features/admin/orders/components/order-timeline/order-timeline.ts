import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { OrderStatusHistoryEventDto } from '../../../../orders/models/order.model';

@Component({
  selector: 'app-admin-order-timeline',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Order activity timeline">
      <h3>Order Activity Timeline</h3>
      @if (history().length === 0) {
        <p class="admin-muted">No status events recorded yet.</p>
      } @else {
        <ul class="admin-timeline-list">
          @for (ev of history(); track ev.id) {
            <li class="admin-timeline-item">
              <div class="admin-timeline-item__head">
                <span class="admin-badge">{{ ev.newStatus }}</span>
                <strong>{{ ev.eventSource }}</strong>
                <span class="admin-muted admin-text-xs">Actor: {{ ev.actorRole }}</span>
                <span class="admin-muted admin-text-xs">{{ ev.occurredAt | date: 'medium' }}</span>
              </div>
              <p class="admin-note-item__body">{{ ev.description }}</p>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class AdminOrderTimelineComponent {
  public readonly history = input.required<readonly OrderStatusHistoryEventDto[]>();
}
