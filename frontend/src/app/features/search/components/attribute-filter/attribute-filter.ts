import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { SearchFacetAttributeGroup } from '../../models/search.model';

@Component({
  selector: 'app-attribute-filter',
  standalone: true,
  templateUrl: './attribute-filter.html',
  styleUrl: './attribute-filter.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttributeFilter {
  public readonly attributeGroups = input<readonly SearchFacetAttributeGroup[]>([]);
  public readonly selectedAttributes = input<Readonly<Record<string, string>>>({});

  public readonly attributeToggled = output<{ key: string; value: string }>();

  protected formatHeading(key: string): string {
    return key.replace(/[_-]+/g, ' ');
  }
}
