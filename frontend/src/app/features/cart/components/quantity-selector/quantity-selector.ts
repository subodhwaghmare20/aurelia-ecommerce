import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-cart-quantity-selector',
  standalone: true,
  templateUrl: './quantity-selector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartQuantitySelector {
  public readonly quantity = input.required<number>();
  public readonly maxQuantity = input.required<number>();
  public readonly disabled = input<boolean>(false);
  public readonly pending = input<boolean>(false);
  public readonly productName = input<string>('product');

  public readonly quantityChanged = output<number>();

  protected readonly effectiveMax = computed(() => Math.max(1, this.maxQuantity()));
  protected readonly canDecrease = computed(
    () => !this.disabled() && !this.pending() && this.quantity() > 1,
  );
  protected readonly canIncrease = computed(
    () => !this.disabled() && !this.pending() && this.quantity() < this.effectiveMax(),
  );

  protected onDecrease(): void {
    if (!this.canDecrease()) {
      return;
    }
    this.quantityChanged.emit(Math.max(1, this.quantity() - 1));
  }

  protected onIncrease(): void {
    if (!this.canIncrease()) {
      return;
    }
    this.quantityChanged.emit(Math.min(this.effectiveMax(), this.quantity() + 1));
  }
}
