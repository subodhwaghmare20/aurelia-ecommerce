import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { OrderFulfillmentStatus, OrderListFilterParams } from '../../models/order.model';

@Component({
  selector: 'app-order-filters',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './order-filters.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderFilters {
  public readonly loading = input<boolean>(false);
  public readonly filtersChanged = output<OrderListFilterParams>();

  protected readonly search = signal('');
  protected readonly status = signal<OrderFulfillmentStatus | ''>('');
  protected readonly dateFrom = signal('');
  protected readonly dateTo = signal('');
  protected readonly sort = signal<'newest' | 'oldest'>('newest');

  protected onApply(): void {
    this.filtersChanged.emit({
      page: 1,
      search: this.search().trim() || undefined,
      status: this.status() || undefined,
      dateFrom: this.dateFrom() || undefined,
      dateTo: this.dateTo() || undefined,
      sort: this.sort(),
    });
  }

  protected onReset(): void {
    this.search.set('');
    this.status.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.sort.set('newest');
    this.onApply();
  }
}
