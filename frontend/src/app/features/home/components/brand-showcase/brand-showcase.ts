import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ApiBrand } from '../../../../core/models/catalog.model';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import type { BrandItem } from '../../models/home.model';

@Component({
  selector: 'app-brand-showcase',
  standalone: true,
  imports: [RouterLink, SectionHeading],
  templateUrl: './brand-showcase.html',
  styleUrl: './brand-showcase.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandShowcase {
  public readonly apiBrands = input<readonly ApiBrand[]>([]);

  protected readonly brands = computed<readonly BrandItem[]>(() =>
    this.apiBrands()
      .slice(0, 8)
      .map((brand) => ({
        id: brand.id,
        name: brand.name,
        slug: brand.slug,
        tagline: brand.countryOfOrigin,
      })),
  );
}
