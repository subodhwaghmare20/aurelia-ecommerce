import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { PaymentError } from '../../components/payment-error/payment-error';
import { PaymentMethodInfo } from '../../components/payment-method-info/payment-method-info';
import { PaymentStatusBadge } from '../../components/payment-status/payment-status';
import { PaymentSummary } from '../../components/payment-summary/payment-summary';
import { PaymentService } from '../../services/payment.service';

@Component({
  selector: 'app-payment-page',
  standalone: true,
  imports: [RouterLink, PaymentSummary, PaymentStatusBadge, PaymentMethodInfo, PaymentError],
  templateUrl: './payment-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentPage implements OnInit {
  protected readonly paymentService = inject(PaymentService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected sessionId = '';

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Complete Payment | Aurelia Commerce',
      description: 'Authorize payment securely via official Razorpay Checkout.',
      canonicalPath: '/checkout/payment',
      robots: 'noindex, nofollow',
    });

    this.sessionId = this.route.snapshot?.queryParamMap?.get('sessionId') ?? '';
    if (this.platformService.isBrowser && this.sessionId) {
      this.paymentService.initiatePayment(this.sessionId).subscribe({ error: () => undefined });
    }
  }

  protected onPayWithRazorpay(): void {
    const init = this.paymentService.initiation();
    if (!init || this.paymentService.isProcessing()) {
      return;
    }

    void this.paymentService.openRazorpayCheckout(init, {
      onVerified: (verified) => {
        void this.router.navigate(['/checkout/payment/result', verified.id]);
      },
      onFailureOrCancel: () => undefined,
    });
  }

  protected onRetry(): void {
    const current = this.paymentService.currentPayment();
    if (!current) {
      if (this.sessionId) {
        this.paymentService.initiatePayment(this.sessionId).subscribe({ error: () => undefined });
      }
      return;
    }

    this.paymentService.retryPayment(current.id).subscribe({ error: () => undefined });
  }
}
