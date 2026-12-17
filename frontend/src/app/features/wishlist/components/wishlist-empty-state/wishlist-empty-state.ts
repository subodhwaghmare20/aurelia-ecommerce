import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-wishlist-empty-state',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './wishlist-empty-state.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WishlistEmptyState {}
