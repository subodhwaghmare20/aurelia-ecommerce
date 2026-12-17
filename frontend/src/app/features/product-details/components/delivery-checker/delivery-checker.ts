import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import type { DeliveryCheckResult } from '../../models/product-details.model';

@Component({
  selector: 'app-delivery-checker',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './delivery-checker.html',
  styleUrl: './delivery-checker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryChecker {
  public readonly estimatedDispatchDays = input<number>(2);
  public readonly freeShippingEligible = input<boolean>(true);
  public readonly returnEligible = input<boolean>(true);
  public readonly returnWindowDays = input<number>(14);
  public readonly replacementEligible = input<boolean>(true);
  public readonly replacementWindowDays = input<number>(7);
  public readonly isOutOfStock = input<boolean>(false);

  protected readonly form = new FormGroup({
    pincode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^[1-9][0-9]{5}$/)],
    }),
  });

  protected readonly hasAttempted = signal(false);
  protected readonly result = signal<DeliveryCheckResult | null>(null);

  protected readonly shippingHeadline = computed(() =>
    this.freeShippingEligible()
      ? 'Eligible for Free Standard Delivery (orders ₹999+).'
      : 'Standard shipping applies (free on orders above ₹999).',
  );

  protected onCheck(): void {
    this.hasAttempted.set(true);
    if (this.form.invalid) {
      this.form.controls.pincode.markAsTouched();
      this.result.set(null);
      return;
    }

    const pincode = this.form.controls.pincode.value.trim();
    const minDays = this.estimatedDispatchDays() + 1;
    const maxDays = this.estimatedDispatchDays() + 3;

    this.result.set({
      pincode,
      isServiceable: !this.isOutOfStock(),
      estimatedWindow: this.isOutOfStock()
        ? 'Currently out of stock for dispatch.'
        : `Estimated ${minDays}–${maxDays} business days after dispatch`,
      shippingFeeNote: this.shippingHeadline(),
      isDemoNotice:
        'Demo estimate only — live courier serviceability will be connected in the Shipping module.',
    });
  }
}
