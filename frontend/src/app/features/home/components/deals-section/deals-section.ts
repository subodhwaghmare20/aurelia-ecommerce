import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mapApiProductToCardItem, type ApiProduct } from '../../../../core/models/catalog.model';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';

@Component({
  selector: 'app-deals-section',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './deals-section.html',
  styleUrl: './deals-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealsSection {
  public readonly products = input<readonly ApiProduct[]>([]);

  protected readonly deals = computed(() =>
    this.products().map((product) => mapApiProductToCardItem(product)),
  );
}
