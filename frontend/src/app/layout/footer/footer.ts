import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { API_CONFIG } from '../../core/config/api.config';
import { PlatformService } from '../../core/services/platform.service';
import { StorefrontPreviewService } from '../../core/services/storefront-preview.service';
import { FOOTER_COLUMNS } from '../../shared/data/navigation-data';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Footer {
  protected readonly apiConfig = inject(API_CONFIG);
  private readonly platformService = inject(PlatformService);
  private readonly previewService = inject(StorefrontPreviewService);

  protected readonly currentYear = new Date().getFullYear();
  protected readonly columns = FOOTER_COLUMNS;
  protected readonly paymentMethods = ['UPI', 'RuPay', 'Visa', 'Mastercard', 'NetBanking'] as const;

  protected scrollToTop(): void {
    const win = this.platformService.getWindow();
    if (!win) {
      return;
    }

    win.scrollTo({
      top: 0,
      behavior: this.platformService.prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  protected onSocialClick(platform: string): void {
    this.previewService.showToast(`${platform} storefront profile link (placeholder).`);
  }
}
