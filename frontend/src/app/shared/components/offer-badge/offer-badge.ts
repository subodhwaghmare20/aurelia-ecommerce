import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ProductBadgeTone } from '../../models/product.model';

export type OfferBadgeVariant = ProductBadgeTone | 'stock-ok' | 'stock-low';

@Component({
  selector: 'app-offer-badge',
  standalone: true,
  templateUrl: './offer-badge.html',
  styleUrl: './offer-badge.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfferBadge {
  public readonly label = input.required<string>();
  public readonly variant = input<OfferBadgeVariant>('deal');
}
