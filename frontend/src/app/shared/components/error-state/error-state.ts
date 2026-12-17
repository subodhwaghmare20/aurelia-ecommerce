import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-error-state',
  standalone: true,
  templateUrl: './error-state.html',
  styleUrl: './error-state.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorState {
  public readonly title = input<string>('Unable to load products');
  public readonly message = input<string>('Something went wrong while fetching catalog data.');
  public readonly retryLabel = input<string>('Try Again');
  public readonly retryClicked = output<void>();
}
