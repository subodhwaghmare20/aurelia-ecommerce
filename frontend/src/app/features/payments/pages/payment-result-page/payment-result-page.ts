import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { OrderService } from '../../../orders/services/order.service';
import { PaymentError } from '../../components/payment-error/payment-error';
import { PaymentStatusBadge } from '../../components/payment-status/payment-status';
import { PaymentSummary } from '../../components/payment-summary/payment-summary';
import { PaymentService } from '../../services/payment.service';

@Component({
  selector: 'app-payment-result-page',
  standalone: true,
  imports: [RouterLink, PaymentSummary, PaymentStatusBadge, PaymentError],
  templateUrl: './payment-result-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentResultPage implements OnInit {
  protected readonly paymentService = inject(PaymentService);
  protected readonly orderService = inject(OrderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Payment Verification Result | Aurelia Commerce',
      description: 'Server-verified payment outcome and reference details.',
      canonicalPath: '/checkout/payment/result',
      robots: 'noindex, nofollow',
    });

    const paymentId = this.route.snapshot?.paramMap?.get('paymentId') ?? '';
    if (this.platformService.isBrowser && paymentId) {
      this.paymentService.getPayment(paymentId).subscribe({ error: () => undefined });
    }
  }

  protected onPlaceOrder(): void {
    const payment = this.paymentService.currentPayment();
    if (!payment || payment.status !== 'captured' || this.orderService.isSubmitting()) {
      return;
    }

    const idempotencyKey = `ord_web_${payment.checkoutSessionId}_${payment.id}`;
    this.orderService
      .placeOrder({
        checkoutSessionId: payment.checkoutSessionId,
        paymentId: payment.id,
        idempotencyKey,
      })
      .subscribe({
        next: (order) => {
          void this.router.navigate(['/order-confirmation', order.orderNumber]);
        },
        error: () => undefined,
      });
  }

  protected onRetry(): void {
    const payment = this.paymentService.currentPayment();
    if (!payment) {
      return;
    }
    this.paymentService.retryPayment(payment.id).subscribe({
      next: () => {
        void this.router.navigate(['/checkout/payment'], {
          queryParams: { sessionId: payment.checkoutSessionId },
        });
      },
      error: () => undefined,
    });
  }
}
