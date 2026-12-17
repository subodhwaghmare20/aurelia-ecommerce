import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

@Component({
  selector: 'app-quantity-selector',
  standalone: true,
  templateUrl: './quantity-selector.html',
  styleUrl: './quantity-selector.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuantitySelector {
  public readonly quantity = model<number>(1);
  public readonly maxStock = input<number>(10);
  public readonly disabled = input<boolean>(false);

  protected readonly effectiveMax = computed(() => Math.max(1, this.maxStock()));
  protected readonly canDecrement = computed(() => !this.disabled() && this.quantity() > 1);
  protected readonly canIncrement = computed(
    () => !this.disabled() && this.quantity() < this.effectiveMax(),
  );

  protected decrement(): void {
    if (!this.canDecrement()) {
      return;
    }
    this.quantity.update((q) => Math.max(1, q - 1));
  }

  protected increment(): void {
    if (!this.canIncrement()) {
      return;
    }
    this.quantity.update((q) => Math.min(this.effectiveMax(), q + 1));
  }
}
