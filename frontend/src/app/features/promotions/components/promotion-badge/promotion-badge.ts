import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-promotion-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (label(); as text) {
      <span class="promo-chip" [class.promo-chip--coupon]="tone() === 'coupon'">
        {{ text }}
      </span>
    }
  `,
  styles: [
    `
      .promo-chip {
        display: inline-flex;
        align-items: center;
        padding: 0.16rem 0.5rem;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fde68a;
        line-height: 1.25;
      }
      .promo-chip--coupon {
        background: #ecfdf5;
        color: #065f46;
        border-color: #a7f3d0;
      }
    `,
  ],
})
export class PromotionBadgeComponent {
  public readonly label = input<string | null>(null);
  public readonly tone = input<'campaign' | 'coupon'>('campaign');
}
