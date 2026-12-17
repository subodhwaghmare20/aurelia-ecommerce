import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ProductSpecification } from '../../../../core/models/catalog.model';

@Component({
  selector: 'app-product-specifications',
  standalone: true,
  templateUrl: './product-specifications.html',
  styleUrl: './product-specifications.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductSpecifications {
  public readonly specifications = input<readonly ProductSpecification[]>([]);
  public readonly attributes = input<Readonly<Record<string, string>>>({});

  protected readonly visibleRows = computed<readonly ProductSpecification[]>(() => {
    const rows = this.specifications().filter(
      (spec) => spec.label.trim().length > 0 && spec.value.trim().length > 0,
    );

    if (rows.length > 0) {
      return rows;
    }

    return Object.entries(this.attributes())
      .filter(([, val]) => val.trim().length > 0)
      .map(([key, value]) => ({
        key,
        label: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        value,
        group: 'Attributes',
      }));
  });
}
