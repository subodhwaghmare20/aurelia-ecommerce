import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ShipmentTrackingEventRecord } from '../../models/admin-shipments.model';

@Component({
  selector: 'app-admin-shipment-timeline',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Shipment tracking timeline">
      <h3>Shipment Tracking History</h3>
      @if (events().length === 0) {
        <p class="admin-muted">No tracking checkpoints recorded yet.</p>
      } @else {
        <ul class="admin-timeline-list">
          @for (ev of events(); track ev.id) {
            <li class="admin-timeline-item">
              <div class="admin-timeline-item__head">
                <span class="admin-badge">{{ ev.eventCode }}</span>
                @if (ev.isCarrierConfirmed) {
                  <span class="admin-badge admin-badge--success">Carrier Confirmed</span>
                } @else {
                  <span class="admin-badge admin-badge--warning">Manual / Internal</span>
                }
                @if (ev.location) {
                  <span class="admin-muted admin-text-xs">Location: {{ ev.location }}</span>
                }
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
export class AdminShipmentTimelineComponent {
  public readonly events = input.required<readonly ShipmentTrackingEventRecord[]>();
}
