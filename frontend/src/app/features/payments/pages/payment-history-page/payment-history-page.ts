import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../../../core/services/seo.service';
import { AccountShell } from '../../../account/components/account-shell/account-shell';
import { CatalogPagination } from '../../../catalog/components/catalog-pagination/catalog-pagination';
import { PaymentService } from '../../services/payment.service';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

@Component({
  selector: 'app-payment-history-page',
  standalone: true,
  imports: [RouterLink, DatePipe, AccountShell, CatalogPagination],
  templateUrl: './payment-history-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentHistoryPage implements OnInit {
  protected readonly paymentService = inject(PaymentService);
  private readonly seoService = inject(SeoService);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Payment History | Aurelia Commerce',
      description: 'View your customer payment transactions and verification statuses.',
      canonicalPath: '/account/payments',
      robots: 'noindex, nofollow',
    });

    this.loadPage(1);
  }

  protected loadPage(page: number): void {
    this.paymentService.loadPaymentHistory(page, 10).subscribe({ error: () => undefined });
  }

  protected formatAmount(amount: number): string {
    return INR_FORMATTER.format(amount);
  }
}
