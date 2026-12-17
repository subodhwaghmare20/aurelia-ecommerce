import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { OrderCard } from '../../components/order-card/order-card';
import { OrderFilters } from '../../components/order-filters/order-filters';
import type { OrderListFilterParams, OrderListItemDto } from '../../models/order.model';
import { OrderService } from '../../services/order.service';

@Component({
  selector: 'app-order-list-page',
  standalone: true,
  imports: [RouterLink, FormsModule, AccountShell, OrderFilters, OrderCard],
  templateUrl: './order-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderListPage implements OnInit {
  protected readonly orderService = inject(OrderService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly currentFilters = signal<OrderListFilterParams>({
    page: 1,
    limit: 10,
    sort: 'newest',
  });
  protected readonly cancellingOrder = signal<OrderListItemDto | null>(null);
  protected readonly cancellationReason = signal('');
  protected readonly cancelValidationError = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'My Orders | Aurelia Commerce',
      description:
        'View order history, track shipment milestones, and manage eligible cancellations.',
      canonicalPath: '/account/orders',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.fetchOrders({ page: 1, limit: 10, sort: 'newest' });
    }
  }

  protected onFiltersChanged(filters: OrderListFilterParams): void {
    this.fetchOrders({ ...filters, page: 1, limit: 10 });
  }

  protected onPageChange(nextPage: number): void {
    this.fetchOrders({ ...this.currentFilters(), page: nextPage });
  }

  protected openCancelDialog(order: OrderListItemDto): void {
    this.cancellingOrder.set(order);
    this.cancellationReason.set('');
    this.cancelValidationError.set(null);
  }

  protected closeCancelDialog(): void {
    this.cancellingOrder.set(null);
    this.cancelValidationError.set(null);
  }

  protected confirmCancellation(): void {
    const target = this.cancellingOrder();
    const reason = this.cancellationReason().trim();
    if (!target) {
      return;
    }
    if (reason.length < 3) {
      this.cancelValidationError.set(
        'Please enter a brief cancellation reason (at least 3 characters).',
      );
      return;
    }

    this.cancelValidationError.set(null);
    this.orderService.cancelOrder(target.orderNumber, reason).subscribe({
      next: () => {
        this.cancellingOrder.set(null);
      },
      error: () => undefined,
    });
  }

  private fetchOrders(filters: OrderListFilterParams): void {
    this.currentFilters.set(filters);
    this.orderService.loadOrders(filters).subscribe({ error: () => undefined });
  }
}
