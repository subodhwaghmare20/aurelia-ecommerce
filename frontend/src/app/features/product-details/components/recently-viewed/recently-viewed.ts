import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import type { RecentlyViewedItem } from '../../models/product-details.model';

@Component({
  selector: 'app-recently-viewed',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './recently-viewed.html',
  styleUrl: './recently-viewed.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentlyViewed {
  public readonly items = input<readonly RecentlyViewedItem[]>([]);
}
