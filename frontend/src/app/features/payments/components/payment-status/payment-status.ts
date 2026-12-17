import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PaymentStatus, PublicPaymentDto } from '../../models/payment.models';

@Component({
  selector: 'app-payment-status',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './payment-status.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentStatusBadge {
  public readonly payment = input.required<PublicPaymentDto>();

  protected readonly statusDisplay = computed<{
    readonly label: string;
    readonly toneClass: string;
  }>(() => {
    const s: PaymentStatus = this.payment().status;
    switch (s) {
      case 'captured':
        return { label: 'Captured & Verified', toneClass: 'acct-badge--success' };
      case 'authorized':
        return { label: 'Authorized (Pending Capture)', toneClass: 'acct-badge--warning' };
      case 'pending':
      case 'created':
        return { label: 'Pending Confirmation', toneClass: 'acct-badge--warning' };
      case 'refunded':
        return { label: 'Refunded', toneClass: 'acct-badge' };
      case 'partially_refunded':
        return { label: 'Partially Refunded', toneClass: 'acct-badge--warning' };
      case 'cancelled':
        return { label: 'Cancelled by Customer', toneClass: 'acct-badge--warning' };
      case 'expired':
        return { label: 'Expired', toneClass: 'acct-badge--danger' };
      case 'failed':
      default:
        return { label: 'Payment Failed', toneClass: 'acct-badge--danger' };
    }
  });
}
