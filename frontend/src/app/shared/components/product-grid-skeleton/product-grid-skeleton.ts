import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-product-grid-skeleton',
  standalone: true,
  templateUrl: './product-grid-skeleton.html',
  styleUrl: './product-grid-skeleton.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductGridSkeleton {
  public readonly count = input<number>(8);

  protected readonly placeholders = computed(() =>
    Array.from({ length: this.count() }, (_, index) => index),
  );
}
