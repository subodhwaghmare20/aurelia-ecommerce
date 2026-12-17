import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StorefrontPreviewService } from '../../core/services/storefront-preview.service';
import { CATEGORY_NAV_ITEMS } from '../../shared/data/navigation-data';

@Component({
  selector: 'app-mobile-menu',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './mobile-menu.html',
  styleUrl: './mobile-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileMenu {
  protected readonly previewService = inject(StorefrontPreviewService);
  public readonly isOpen = input<boolean>(false);
  public readonly closeMenu = output<void>();

  protected readonly categories = CATEGORY_NAV_ITEMS;
  protected readonly expandedCategoryId = signal<string | null>('electronics');

  protected toggleCategory(id: string): void {
    this.expandedCategoryId.update((current) => (current === id ? null : id));
  }

  protected selectCategory(id: string): void {
    this.previewService.setActiveCategory(id);
    this.closeMenu.emit();
  }
}
