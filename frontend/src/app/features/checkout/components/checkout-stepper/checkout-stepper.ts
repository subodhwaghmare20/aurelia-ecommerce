import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { CheckoutStepNumber } from '../../models/checkout.models';

interface StepDef {
  readonly num: CheckoutStepNumber;
  readonly label: string;
}

const CHECKOUT_STEPS: readonly StepDef[] = [
  { num: 1, label: 'Delivery Address' },
  { num: 2, label: 'Shipping Method' },
  { num: 3, label: 'Order Review' },
  { num: 4, label: 'Payment Prep' },
];

@Component({
  selector: 'app-checkout-stepper',
  standalone: true,
  templateUrl: './checkout-stepper.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutStepper {
  public readonly currentStep = input.required<CheckoutStepNumber>();
  public readonly highestUnlockedStep = input.required<CheckoutStepNumber>();
  public readonly stepSelected = output<CheckoutStepNumber>();

  protected readonly steps = CHECKOUT_STEPS;

  protected onSelectStep(step: CheckoutStepNumber): void {
    if (step <= this.highestUnlockedStep()) {
      this.stepSelected.emit(step);
    }
  }
}
