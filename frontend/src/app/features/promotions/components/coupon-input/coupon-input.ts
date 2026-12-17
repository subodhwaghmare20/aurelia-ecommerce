import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-coupon-input',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="promo-coupon-box">
      <label class="promo-coupon-box__label" for="promo-coupon-code-input">
        Promo / Coupon Code
      </label>

      <form class="promo-coupon-box__form" (ngSubmit)="submitCode()">
        <input
          id="promo-coupon-code-input"
          type="text"
          name="couponCode"
          class="promo-coupon-box__input"
          [ngModel]="codeValue()"
          (ngModelChange)="onCodeInput($event)"
          [disabled]="submitting()"
          placeholder="e.g. SAVE10"
          maxlength="40"
          autocomplete="off"
          aria-describedby="promo-coupon-status"
        />

        <button
          type="submit"
          class="auth-btn promo-coupon-box__btn"
          [disabled]="submitting() || !codeValue().trim()"
        >
          {{ submitting() ? 'Applying...' : 'Apply' }}
        </button>
      </form>

      @if (errorMessage(); as err) {
        <p
          id="promo-coupon-status"
          class="promo-coupon-box__msg promo-coupon-box__msg--error"
          role="alert"
        >
          {{ err }}
        </p>
      } @else if (successMessage(); as ok) {
        <p
          id="promo-coupon-status"
          class="promo-coupon-box__msg promo-coupon-box__msg--success"
          role="status"
        >
          {{ ok }}
        </p>
      }
    </div>
  `,
  styles: [
    `
      .promo-coupon-box {
        margin: 0.85rem 0;
        padding-top: 0.85rem;
        border-top: 1px solid #e2e8f0;
      }
      .promo-coupon-box__label {
        display: block;
        font-size: 0.8rem;
        font-weight: 600;
        color: #334155;
        margin-bottom: 0.4rem;
      }
      .promo-coupon-box__form {
        display: flex;
        gap: 0.5rem;
        align-items: stretch;
      }
      .promo-coupon-box__input {
        flex: 1;
        min-width: 0;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 0.5rem 0.7rem;
        font-size: 0.88rem;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }
      .promo-coupon-box__input:focus {
        outline: 2px solid #0f172a;
        outline-offset: 1px;
      }
      .promo-coupon-box__btn {
        width: auto;
        min-width: 84px;
        padding: 0.5rem 0.9rem;
        font-size: 0.85rem;
      }
      .promo-coupon-box__msg {
        margin: 0.45rem 0 0;
        font-size: 0.78rem;
        line-height: 1.35;
      }
      .promo-coupon-box__msg--error {
        color: #b91c1c;
      }
      .promo-coupon-box__msg--success {
        color: #047857;
      }
    `,
  ],
})
export class CouponInputComponent {
  public readonly submitting = input<boolean>(false);
  public readonly errorMessage = input<string | null>(null);
  public readonly successMessage = input<string | null>(null);
  public readonly resetSignal = input<number>(0);

  public readonly applyCoupon = output<string>();

  protected readonly codeValue = signal<string>('');

  constructor() {
    effect(() => {
      const seq = this.resetSignal();
      if (seq > 0) {
        this.codeValue.set('');
      }
    });
  }

  protected onCodeInput(next: string): void {
    this.codeValue.set((next ?? '').toUpperCase());
  }

  protected submitCode(): void {
    const trimmed = this.codeValue().trim().toUpperCase();
    if (!trimmed || this.submitting()) {
      return;
    }
    this.applyCoupon.emit(trimmed);
  }
}
