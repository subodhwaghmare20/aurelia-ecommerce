import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { PublicPaymentDto } from '../../models/payment.models';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

@Component({
  selector: 'app-payment-summary',
  standalone: true,
  templateUrl: './payment-summary.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentSummary {
  public readonly payment = input.required<PublicPaymentDto>();

  protected formatAmount(amount: number): string {
    return INR_FORMATTER.format(amount);
  }
}
