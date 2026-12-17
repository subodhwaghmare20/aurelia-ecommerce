import { computed, Injectable, signal } from '@angular/core';
import type {
  CheckoutSessionDto,
  CheckoutStepNumber,
  CheckoutValidationResultDto,
  ShippingMethodOptionDto,
} from '../models/checkout.models';

@Injectable({ providedIn: 'root' })
export class CheckoutStateService {
  private readonly sessionSignal = signal<CheckoutSessionDto | null>(null);
  private readonly shippingOptionsSignal = signal<readonly ShippingMethodOptionDto[]>([]);
  private readonly shippingDeliveryNoteSignal = signal<string>(
    'Delivery windows shown are estimates and not live carrier commitments.',
  );
  private readonly validationSignal = signal<CheckoutValidationResultDto | null>(null);
  private readonly currentStepSignal = signal<CheckoutStepNumber>(1);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly mutatingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);
  private readonly expiredSignal = signal<boolean>(false);

  public readonly session = this.sessionSignal.asReadonly();
  public readonly shippingOptions = this.shippingOptionsSignal.asReadonly();
  public readonly shippingDeliveryNote = this.shippingDeliveryNoteSignal.asReadonly();
  public readonly validation = this.validationSignal.asReadonly();
  public readonly currentStep = this.currentStepSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly isMutating = this.mutatingSignal.asReadonly();
  public readonly errorMessage = this.errorSignal.asReadonly();
  public readonly isExpired = this.expiredSignal.asReadonly();

  public readonly highestUnlockedStep = computed<CheckoutStepNumber>(() => {
    const s = this.sessionSignal();
    if (!s) return 1;
    if (s.status === 'payment_ready') return 4;
    if (s.status === 'review_ready' && s.selectedAddress && s.shippingMethod) return 3;
    if (s.selectedAddress) return 2;
    return 1;
  });

  public setSession(session: CheckoutSessionDto, forceStep?: CheckoutStepNumber): void {
    this.sessionSignal.set(session);
    this.errorSignal.set(null);
    this.expiredSignal.set(session.status === 'expired');

    if (forceStep !== undefined) {
      this.currentStepSignal.set(forceStep);
      return;
    }

    if (session.status === 'payment_ready') {
      this.currentStepSignal.set(4);
    } else if (
      session.status === 'review_ready' &&
      session.selectedAddress &&
      session.shippingMethod
    ) {
      this.currentStepSignal.set(3);
    } else if (session.selectedAddress) {
      this.currentStepSignal.set(2);
    } else {
      this.currentStepSignal.set(1);
    }
  }

  public setShippingOptions(
    options: readonly ShippingMethodOptionDto[],
    deliveryNote: string,
  ): void {
    this.shippingOptionsSignal.set(options);
    this.shippingDeliveryNoteSignal.set(deliveryNote);
  }

  public setValidation(validation: CheckoutValidationResultDto | null): void {
    this.validationSignal.set(validation);
    if (validation) {
      this.sessionSignal.set(validation.session);
    }
  }

  public setStep(step: CheckoutStepNumber): void {
    if (step <= this.highestUnlockedStep()) {
      this.currentStepSignal.set(step);
    }
  }

  public setLoading(loading: boolean): void {
    this.loadingSignal.set(loading);
  }

  public setMutating(mutating: boolean): void {
    this.mutatingSignal.set(mutating);
  }

  public setError(message: string | null, expired = false): void {
    this.errorSignal.set(message);
    this.expiredSignal.set(expired);
  }

  public reset(): void {
    this.sessionSignal.set(null);
    this.shippingOptionsSignal.set([]);
    this.validationSignal.set(null);
    this.currentStepSignal.set(1);
    this.errorSignal.set(null);
    this.expiredSignal.set(false);
  }
}
