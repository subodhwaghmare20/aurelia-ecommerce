import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { CartWarningDto } from '../../models/cart.models';

@Component({
  selector: 'app-cart-stock-warning',
  standalone: true,
  templateUrl: './cart-stock-warning.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartStockWarning {
  public readonly warnings = input<readonly CartWarningDto[]>([]);
}
