import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { AdminShipment } from '../../models/admin-shipments.model';

@Component({
  selector: 'app-admin-package-details',
  standalone: true,
  imports: [CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Package and shipping label metadata">
      <h3>Package &amp; Carrier Summary</h3>
      <div class="admin-fin-grid">
        <span
          >Packages: <strong>{{ shipment().packageCount }}</strong></span
        >
        <span>
          Weight:
          <strong>{{
            shipment().packageWeightGrams ? shipment().packageWeightGrams + ' g' : 'Not specified'
          }}</strong>
        </span>
        <span>
          Shipping Cost:
          <strong>{{ shipment().shippingCost | currency: 'INR' : 'symbol' : '1.0-2' }}</strong>
          ({{ shipment().shippingCostSource }})
        </span>
        <span
          >Dispatch Hub:
          <strong>{{ shipment().warehouseName }} ({{ shipment().warehouseCode }})</strong></span
        >
      </div>

      <div style="margin-top: 0.75rem">
        <strong>Shipping Label:</strong>
        @if (shipment().label.available && shipment().label.externalUrl) {
          <a
            [href]="shipment().label.externalUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="admin-btn admin-btn--sm admin-btn--secondary"
            style="margin-left: 0.5rem"
          >
            Download Carrier Label
          </a>
        } @else {
          <span class="admin-muted">
            No external carrier label generated (manual shipment mode).</span
          >
        }
      </div>

      <div class="admin-table-wrap" style="margin-top: 1rem">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Variant</th>
              <th>Packed Qty</th>
            </tr>
          </thead>
          <tbody>
            @for (item of shipment().items; track item.orderItemId) {
              <tr>
                <td>{{ item.productName }}</td>
                <td>
                  <code>{{ item.sku }}</code>
                </td>
                <td>{{ item.variantId || '—' }}</td>
                <td>
                  <strong>{{ item.quantity }}</strong>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class AdminPackageDetailsComponent {
  public readonly shipment = input.required<AdminShipment>();
}
