import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-product-description',
  standalone: true,
  templateUrl: './product-description.html',
  styleUrl: './product-description.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDescription {
  public readonly shortDescription = input.required<string>();
  public readonly fullDescription = input.required<string>();
  public readonly packageContents = input<readonly string[]>([]);
  public readonly tags = input<readonly string[]>([]);
}
