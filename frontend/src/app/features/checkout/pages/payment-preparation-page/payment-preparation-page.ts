import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { CheckoutProductList } from '../../components/checkout-product-list/checkout-product-list';
import type { CheckoutSessionDto } from '../../models/checkout.models';
import { CheckoutService } from '../../services/checkout.service';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-payment-preparation-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CheckoutProductList],
  templateUrl: './payment-preparation-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentPreparationPage implements OnInit {
  protected readonly checkoutService = inject(CheckoutService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformService = inject(PlatformService);

  public readonly externalSession = input<CheckoutSessionDto | null>(null);
  public readonly backClicked = output<void>();

  protected readonly paymentBoundaryNotice = signal<boolean>(false);

  protected readonly activeSession = computed(
    () => this.externalSession() ?? this.checkoutService.session(),
  );

  public ngOnInit(): void {
    const paramId = this.route.snapshot?.paramMap?.get('sessionId');
    if (this.platformService.isBrowser && !this.externalSession() && paramId) {
      this.checkoutService.loadSession(paramId).subscribe({ error: () => undefined });
    }
  }

  protected formatCurrency(amount: number): string {
    return INR_FORMATTER.format(amount);
  }

  protected onContinueToPayment(): void {
    const session = this.activeSession();
    if (!session || session.paymentPreparationStatus !== 'ready_for_module_12') {
      this.paymentBoundaryNotice.set(true);
      return;
    }

    void this.router.navigate(['/checkout/payment'], {
      queryParams: { sessionId: session.sessionId },
    });
  }
}
