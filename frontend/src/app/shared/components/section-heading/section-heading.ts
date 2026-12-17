import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-section-heading',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './section-heading.html',
  styleUrl: './section-heading.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionHeading {
  public readonly headingId = input.required<string>();
  public readonly title = input.required<string>();
  public readonly eyebrow = input<string>();
  public readonly subtitle = input<string>();
  public readonly actionLabel = input<string>();
  public readonly actionRoute = input<string>('/');
  public readonly actionQueryParams = input<Readonly<Record<string, string>>>();
  public readonly actionFragment = input<string>();
  public readonly actionClicked = output<void>();
}
