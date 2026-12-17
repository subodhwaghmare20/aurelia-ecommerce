import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatInr } from '../../utils/currency.util';
import type { OrderListItemDto } from '../../models/order.model';
import { OrderStatusBadge } from '../order-status-badge/order-status-badge';

@Component({
  selector: 'app-order-card',
  standalone: true,
  imports: [RouterLink, DatePipe, OrderStatusBadge],
  templateUrl: './order-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderCard {
  public readonly order = input.required<OrderListItemDto>();
  public readonly busy = input<boolean>(false);
  public readonly cancelRequested = output<OrderListItemDto>();

  protected readonly formatInr = formatInr;

  protected onCancelClick(): void {
    this.cancelRequested.emit(this.order());
  }
}
