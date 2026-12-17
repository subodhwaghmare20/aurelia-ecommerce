import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-comparison-differences',
  standalone: true,
  templateUrl: './comparison-differences.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonDifferences {
  public readonly highlightDifferences = input<boolean>(true);
  public readonly showDifferencesOnly = input<boolean>(false);
  public readonly productCount = input<number>(0);

  public readonly highlightToggled = output<boolean>();
  public readonly onlyDifferencesToggled = output<boolean>();
  public readonly clearClicked = output<void>();
}
