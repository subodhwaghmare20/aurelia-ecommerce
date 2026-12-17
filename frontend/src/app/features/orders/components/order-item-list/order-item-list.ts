import { KeyValuePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatInr } from '../../utils/currency.util';
import type { OrderItemSnapshotDto } from '../../models/order.model';

@Component({
  selector: 'app-order-item-list',
  standalone: true,
  imports: [RouterLink, KeyValuePipe],
  templateUrl: './order-item-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderItemList {
  public readonly items = input.required<readonly OrderItemSnapshotDto[]>();
  protected readonly formatInr = formatInr;
}
