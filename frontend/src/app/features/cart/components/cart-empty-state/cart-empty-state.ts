import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-cart-empty-state',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './cart-empty-state.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartEmptyState {}
