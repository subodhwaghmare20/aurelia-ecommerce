import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { OrderItemSnapshotDto } from '../../../../orders/models/order.model';
import type { OrderShippableItemAllocation } from '../../models/admin-orders.model';

@Component({
  selector: 'app-admin-order-items',
  standalone: true,
  imports: [CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" aria-label="Historical order item snapshots">
      <h3>Ordered Items (Immutable Purchase Snapshots)</h3>
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU / Variant</th>
              <th>Qty</th>
              <th>Shipped / Remaining</th>
              <th>Unit Price</th>
              <th>Discount</th>
              <th>Tax</th>
              <th>Line Total</th>
            </tr>
          </thead>
          <tbody>
            @for (item of items(); track item.itemId) {
              <tr>
                <td>
                  <div class="admin-tree-cell">
                    <img
                      [src]="item.productImage"
                      [alt]="item.productName"
                      class="admin-thumb-sm"
                    />
                    <strong>{{ item.productName }}</strong>
                  </div>
                </td>
                <td>
                  <code>{{ item.sku }}</code>
                  @if (item.variantId) {
                    <div class="admin-muted admin-text-xs">Var: {{ item.variantId }}</div>
                  }
                </td>
                <td>{{ item.quantity }}</td>
                <td class="admin-text-xs">
                  @if (allocFor(item.itemId); as alloc) {
                    <span
                      >{{ alloc.shippedQuantity }} shipped /
                      <strong>{{ alloc.remainingQuantity }}</strong> left</span
                    >
                  } @else {
                    <span>—</span>
                  }
                </td>
                <td>{{ item.finalUnitPrice | currency: currency() : 'symbol' : '1.0-2' }}</td>
                <td>{{ item.discountPerUnit | currency: currency() : 'symbol' : '1.0-2' }}</td>
                <td>{{ item.taxAmount | currency: currency() : 'symbol' : '1.0-2' }}</td>
                <td>
                  <strong>{{ item.lineTotal | currency: currency() : 'symbol' : '1.0-2' }}</strong>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class AdminOrderItemsComponent {
  public readonly items = input.required<readonly OrderItemSnapshotDto[]>();
  public readonly allocations = input<readonly OrderShippableItemAllocation[]>([]);
  public readonly currency = input<string>('INR');

  protected allocFor(orderItemId: string): OrderShippableItemAllocation | undefined {
    return this.allocations().find((a) => a.orderItemId === orderItemId);
  }
}
