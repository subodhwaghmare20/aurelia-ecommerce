import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { PaymentEnvironment } from '../../models/payment.models';

@Component({
  selector: 'app-payment-method-info',
  standalone: true,
  templateUrl: './payment-method-info.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentMethodInfo {
  public readonly environment = input<PaymentEnvironment>('test');
}
