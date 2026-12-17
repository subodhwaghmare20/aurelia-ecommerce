import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { OrderAddress } from '../../components/order-address/order-address';
import { OrderItemList } from '../../components/order-item-list/order-item-list';
import { OrderPriceSummary } from '../../components/order-price-summary/order-price-summary';
import { OrderStatusBadge } from '../../components/order-status-badge/order-status-badge';
import { OrderTimeline } from '../../components/order-timeline/order-timeline';
import { OrderService } from '../../services/order.service';

@Component({
  selector: 'app-order-details-page',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    FormsModule,
    AccountShell,
    OrderStatusBadge,
    OrderItemList,
    OrderPriceSummary,
    OrderAddress,
    OrderTimeline,
  ],
  templateUrl: './order-details.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderDetailsPage implements OnInit {
  protected readonly orderService = inject(OrderService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly showCancelForm = signal(false);
  protected readonly cancelReason = signal('');
  protected readonly cancelError = signal<string | null>(null);

  public ngOnInit(): void {
    const orderNumber = this.route.snapshot?.paramMap?.get('orderNumber') ?? '';

    this.seoService.updateMetadata({
      title: orderNumber
        ? `Order ${orderNumber} | Aurelia Commerce`
        : 'Order Details | Aurelia Commerce',
      description:
        'Inspect order items, payment breakdown, tracking timeline, and printable summary.',
      canonicalPath: '/account/orders',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser && orderNumber) {
      this.orderService.getOrderDetails(orderNumber).subscribe({ error: () => undefined });
      this.orderService.getOrderTracking(orderNumber).subscribe({ error: () => undefined });
    }
  }

  protected onPrintSummary(): void {
    if (this.platformService.isBrowser && typeof window.print === 'function') {
      window.print();
    }
  }

  protected onSubmitCancel(): void {
    const order = this.orderService.currentOrder();
    const reason = this.cancelReason().trim();
    if (!order) {
      return;
    }
    if (reason.length < 3) {
      this.cancelError.set('Please enter a brief cancellation reason (minimum 3 characters).');
      return;
    }

    this.cancelError.set(null);
    this.orderService.cancelOrder(order.orderNumber, reason).subscribe({
      next: () => {
        this.showCancelForm.set(false);
        this.cancelReason.set('');
      },
      error: () => undefined,
    });
  }
}
