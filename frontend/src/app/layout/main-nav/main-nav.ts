import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StorefrontPreviewService } from '../../core/services/storefront-preview.service';
import { CATEGORY_NAV_ITEMS } from '../../shared/data/navigation-data';

@Component({
  selector: 'app-main-nav',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './main-nav.html',
  styleUrl: './main-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainNav {
  protected readonly previewService = inject(StorefrontPreviewService);
  protected readonly categories = CATEGORY_NAV_ITEMS;
  protected readonly openDropdownId = signal<string | null>(null);

  protected openDropdown(id: string): void {
    this.openDropdownId.set(id);
  }

  protected closeDropdown(): void {
    this.openDropdownId.set(null);
  }

  protected selectCategory(id: string): void {
    this.previewService.setActiveCategory(id);
    this.closeDropdown();
  }
}
