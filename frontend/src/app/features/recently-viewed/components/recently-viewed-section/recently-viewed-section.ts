import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { ProductCard } from '../../../../shared/components/product-card/product-card';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import { RecentlyViewedService } from '../../services/recently-viewed.service';

@Component({
  selector: 'app-recently-viewed-section',
  standalone: true,
  imports: [SectionHeading, ProductCard],
  templateUrl: './recently-viewed-section.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentlyViewedSection {
  private readonly recentlyViewedService = inject(RecentlyViewedService);
  private readonly authService = inject(AuthService);

  public readonly title = input<string>('Recently Viewed Products');
  public readonly subtitle = input<string>('Pick up right where you left off');
  public readonly excludeProductId = input<string | undefined>(undefined);
  public readonly limit = input<number>(4);

  protected readonly cards = computed(() =>
    this.recentlyViewedService.getCards(this.excludeProductId(), this.limit()),
  );

  protected readonly viewAllRoute = computed(() =>
    this.authService.isAuthenticated() ? '/account/recently-viewed' : undefined,
  );
}
