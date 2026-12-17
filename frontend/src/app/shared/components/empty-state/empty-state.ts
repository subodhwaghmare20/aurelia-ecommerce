import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  templateUrl: './empty-state.html',
  styleUrl: './empty-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyState {
  public readonly title = input<string>('No products found');
  public readonly message = input<string>(
    'Try adjusting your filters or clearing search keywords to view more products.',
  );
  public readonly actionLabel = input<string>();
  public readonly actionClicked = output<void>();
}
