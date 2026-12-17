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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { StorefrontPreviewService } from '../../../../core/services/storefront-preview.service';
import { CheckoutProductList } from '../../components/checkout-product-list/checkout-product-list';
import type { CheckoutSessionDto } from '../../models/checkout.models';
import { CheckoutService } from '../../services/checkout.service';

@Component({
  selector: 'app-checkout-review-page',
  standalone: true,
  imports: [RouterLink, CheckoutProductList],
  templateUrl: './checkout-review-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutReviewPage implements OnInit {
  protected readonly checkoutService = inject(CheckoutService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);
  private readonly toastService = inject(StorefrontPreviewService);

  public readonly externalSession = input<CheckoutSessionDto | null>(null);
  public readonly backClicked = output<void>();
  public readonly confirmed = output<CheckoutSessionDto>();

  protected readonly customerConfirmedCheck = signal<boolean>(false);

  protected readonly activeSession = computed(
    () => this.externalSession() ?? this.checkoutService.session(),
  );

  public ngOnInit(): void {
    const paramId = this.route.snapshot?.paramMap?.get('sessionId');
    if (this.platformService.isBrowser && !this.externalSession() && paramId) {
      this.checkoutService.loadSession(paramId).subscribe({
        next: (session) => {
          this.checkoutService
            .validateSession(session.sessionId)
            .subscribe({ error: () => undefined });
        },
        error: () => undefined,
      });
    } else if (this.platformService.isBrowser && this.activeSession()) {
      const sid = this.activeSession()!.sessionId;
      this.checkoutService.validateSession(sid).subscribe({ error: () => undefined });
    }
  }

  protected onRevalidate(): void {
    const session = this.activeSession();
    if (!session) {
      return;
    }
    this.checkoutService.validateSession(session.sessionId).subscribe({
      next: (res) => {
        this.toastService.showToast(
          res.valid
            ? 'Cart prices, taxes, shipping, and stock verified cleanly.'
            : (res.blockingIssues[0] ?? 'Please review blocking issues below.'),
        );
      },
      error: () => undefined,
    });
  }

  protected onConfirmReview(): void {
    const session = this.activeSession();
    if (!session || !this.customerConfirmedCheck()) {
      return;
    }

    this.checkoutService.confirmReview(session.sessionId).subscribe({
      next: (updated) => {
        this.confirmed.emit(updated);
      },
      error: () => undefined,
    });
  }
}
