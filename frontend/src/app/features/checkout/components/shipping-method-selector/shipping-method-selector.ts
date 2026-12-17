import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import type { ShippingMethodCode, ShippingMethodOptionDto } from '../../models/checkout.models';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

@Component({
  selector: 'app-shipping-method-selector',
  standalone: true,
  templateUrl: './shipping-method-selector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShippingMethodSelector {
  public readonly options = input<readonly ShippingMethodOptionDto[]>([]);
  public readonly deliveryNote = input<string>(
    'Delivery estimates shown are configurable estimates and not live courier commitments.',
  );
  public readonly selectedMethod = input<ShippingMethodCode | null>(null);
  public readonly loading = input<boolean>(false);

  public readonly backClicked = output<void>();
  public readonly shippingConfirmed = output<ShippingMethodCode>();

  protected readonly localMethod = signal<ShippingMethodCode | null>(null);

  constructor() {
    effect(() => {
      const fromSession = this.selectedMethod();
      const opts = this.options();
      if (fromSession && opts.some((o) => o.code === fromSession && o.available)) {
        this.localMethod.set(fromSession);
        return;
      }
      const firstAvailable = opts.find((o) => o.available)?.code ?? null;
      if (!this.localMethod() || !opts.some((o) => o.code === this.localMethod() && o.available)) {
        this.localMethod.set(firstAvailable);
      }
    });
  }

  protected formatCharge(amount: number): string {
    return amount === 0 ? 'Free' : INR_FORMATTER.format(amount);
  }

  protected onContinue(): void {
    const code = this.localMethod();
    if (!code) {
      return;
    }
    this.shippingConfirmed.emit(code);
  }
}
