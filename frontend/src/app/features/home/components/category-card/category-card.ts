import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CategoryCardItem } from '../../models/home.model';

@Component({
  selector: 'app-category-card',
  standalone: true,
  imports: [NgOptimizedImage, RouterLink],
  templateUrl: './category-card.html',
  styleUrl: './category-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryCard {
  public readonly category = input.required<CategoryCardItem>();
}
