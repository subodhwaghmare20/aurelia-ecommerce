import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { formatInr } from '../../utils/currency.util';
import type { OrderPricingBreakdownDto } from '../../models/order.model';

@Component({
  selector: 'app-order-price-summary',
  standalone: true,
  templateUrl: './order-price-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderPriceSummary {
  public readonly pricing = input.required<OrderPricingBreakdownDto>();
  public readonly title = input<string>('Price Breakdown');
  protected readonly formatInr = formatInr;
}
