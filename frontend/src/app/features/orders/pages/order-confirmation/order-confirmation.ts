import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import type { PublicPaymentDto } from '../../../payments/models/payment.models';
import { PaymentService } from '../../../payments/services/payment.service';
import { OrderAddress } from '../../components/order-address/order-address';
import { OrderItemList } from '../../components/order-item-list/order-item-list';
import { OrderPriceSummary } from '../../components/order-price-summary/order-price-summary';
import { OrderStatusBadge } from '../../components/order-status-badge/order-status-badge';
import { OrderService } from '../../services/order.service';

@Component({
  selector: 'app-order-confirmation-page',
  standalone: true,
  imports: [RouterLink, DatePipe, OrderStatusBadge, OrderItemList, OrderAddress, OrderPriceSummary],
  templateUrl: './order-confirmation.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderConfirmationPage implements OnInit {
  protected readonly orderService = inject(OrderService);
  private readonly paymentService = inject(PaymentService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly paymentContext = signal<PublicPaymentDto | null>(null);
  protected orderNumber = '';

  public ngOnInit(): void {
    this.orderNumber = this.route.snapshot?.paramMap?.get('orderNumber') ?? '';
    const paymentId = this.route.snapshot?.queryParamMap?.get('paymentId') ?? '';

    this.seoService.updateMetadata({
      title: 'Order Confirmation | Aurelia Commerce',
      description: 'Order confirmation summary and verified payment status.',
      canonicalPath: '/order-confirmation',
      robots: 'noindex, nofollow',
    });

    if (!this.platformService.isBrowser) {
      return;
    }

    this.orderService.reset();

    if (paymentId && (this.orderNumber === 'pending' || !this.orderNumber)) {
      this.paymentService.getPayment(paymentId).subscribe({
        next: (pay) => this.paymentContext.set(pay),
        error: () => undefined,
      });
      return;
    }

    if (this.orderNumber) {
      this.orderService.getOrderDetails(this.orderNumber).subscribe({ error: () => undefined });
    }
  }
}
