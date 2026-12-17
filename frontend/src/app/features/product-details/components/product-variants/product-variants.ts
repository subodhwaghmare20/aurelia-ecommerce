import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { ProductVariant } from '../../../../core/models/catalog.model';
import { ProductDetailsService } from '../../services/product-details.service';

@Component({
  selector: 'app-product-variants',
  standalone: true,
  templateUrl: './product-variants.html',
  styleUrl: './product-variants.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductVariants {
  private readonly detailsService = inject(ProductDetailsService);

  public readonly variants = input.required<readonly ProductVariant[]>();
  public readonly selectedVariant = input<ProductVariant | null>(null);
  public readonly variantSelected = output<ProductVariant>();

  protected readonly selectedAttributes = computed<Readonly<Record<string, string>>>(() => {
    const active = this.selectedVariant();
    return active?.attributes ?? {};
  });

  protected readonly groups = computed(() =>
    this.detailsService.buildVariantGroups(this.variants(), this.selectedAttributes()),
  );

  protected onSelectOption(key: string, value: string, available: boolean): void {
    if (!available) {
      return;
    }
    const resolved = this.detailsService.resolveVariantForSelection(
      this.variants(),
      this.selectedAttributes(),
      key,
      value,
    );
    if (resolved) {
      this.variantSelected.emit(resolved);
    }
  }
}
