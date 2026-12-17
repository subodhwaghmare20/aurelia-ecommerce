import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import { CartStockWarning } from '../../../cart/components/cart-stock-warning/cart-stock-warning';
import { CheckoutStepper } from '../../components/checkout-stepper/checkout-stepper';
import { CheckoutSummary } from '../../components/checkout-summary/checkout-summary';
import { DeliveryAddressSelector } from '../../components/delivery-address-selector/delivery-address-selector';
import { ShippingMethodSelector } from '../../components/shipping-method-selector/shipping-method-selector';
import type { CheckoutStepNumber, ShippingMethodCode } from '../../models/checkout.models';
import { CheckoutService } from '../../services/checkout.service';
import { CheckoutReviewPage } from '../checkout-review-page/checkout-review-page';
import { PaymentPreparationPage } from '../payment-preparation-page/payment-preparation-page';

@Component({
  selector: 'app-checkout-page',
  standalone: true,
  imports: [
    RouterLink,
    CartStockWarning,
    CheckoutStepper,
    CheckoutSummary,
    DeliveryAddressSelector,
    ShippingMethodSelector,
    CheckoutReviewPage,
    PaymentPreparationPage,
  ],
  templateUrl: './checkout-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutPage implements OnInit {
  protected readonly checkoutService = inject(CheckoutService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  private readonly platformService = inject(PlatformService);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Secure Checkout | Aurelia Commerce',
      description: 'Complete delivery address selection, shipping calculation, and order review.',
      canonicalPath: '/checkout',
      robots: 'noindex, nofollow',
    });

    if (this.platformService.isBrowser) {
      this.initializeCheckoutSession();
    }
  }

  protected initializeCheckoutSession(): void {
    const querySessionId = this.route.snapshot?.queryParamMap?.get('sessionId');
    if (querySessionId) {
      this.checkoutService.loadSession(querySessionId).subscribe({
        next: (session) => {
          if (session.selectedAddress) {
            this.checkoutService.loadShippingMethods(session.sessionId).subscribe({
              error: () => undefined,
            });
          }
        },
        error: () => undefined,
      });
      return;
    }

    this.checkoutService.createSession().subscribe({
      next: (session) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { sessionId: session.sessionId },
          replaceUrl: true,
        });
      },
      error: () => undefined,
    });
  }

  protected onRestartExpiredCheckout(): void {
    this.checkoutService.reset();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true,
    });
    this.checkoutService.createSession().subscribe({
      next: (session) => {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { sessionId: session.sessionId },
          replaceUrl: true,
        });
      },
      error: () => undefined,
    });
  }

  protected onStepSelected(step: CheckoutStepNumber): void {
    this.checkoutService.goToStep(step);
    const session = this.checkoutService.session();
    if (step === 2 && session?.selectedAddress) {
      this.checkoutService
        .loadShippingMethods(session.sessionId)
        .subscribe({ error: () => undefined });
    }
  }

  protected onAddressConfirmed(addressId: string): void {
    const session = this.checkoutService.session();
    if (!session) {
      return;
    }
    this.checkoutService.selectAddress(session.sessionId, addressId, true).subscribe({
      next: (updated) => {
        this.checkoutService.loadShippingMethods(updated.sessionId).subscribe({
          error: () => undefined,
        });
      },
      error: () => undefined,
    });
  }

  protected onShippingConfirmed(method: ShippingMethodCode): void {
    const session = this.checkoutService.session();
    if (!session) {
      return;
    }
    this.checkoutService.selectShippingMethod(session.sessionId, method, true).subscribe({
      error: () => undefined,
    });
  }
}
