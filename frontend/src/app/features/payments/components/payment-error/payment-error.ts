import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-payment-error',
  standalone: true,
  templateUrl: './payment-error.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentError {
  public readonly message = input.required<string>();
  public readonly canRetry = input<boolean>(true);
  public readonly retrying = input<boolean>(false);

  public readonly retryClicked = output<void>();
}
