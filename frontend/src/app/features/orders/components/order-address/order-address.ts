import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { OrderAddressSnapshotDto } from '../../models/order.model';

@Component({
  selector: 'app-order-address',
  standalone: true,
  templateUrl: './order-address.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderAddress {
  public readonly address = input.required<OrderAddressSnapshotDto>();
  public readonly heading = input<string>('Shipping Address Snapshot');
}
