import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ApiCategory } from '../../../../core/models/catalog.model';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import type { CategoryCardItem } from '../../models/home.model';
import { CategoryCard } from '../category-card/category-card';

@Component({
  selector: 'app-category-section',
  standalone: true,
  imports: [SectionHeading, CategoryCard],
  templateUrl: './category-section.html',
  styleUrl: './category-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategorySection {
  public readonly apiCategories = input<readonly ApiCategory[]>([]);

  protected readonly categories = computed<readonly CategoryCardItem[]>(() =>
    this.apiCategories()
      .slice(0, 8)
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        image: cat.image.url || '/images/categories/electronics.svg',
        ctaLabel: `Browse ${cat.name}`,
      })),
  );
}
