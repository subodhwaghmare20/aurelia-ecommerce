import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlatformService } from '../../../../core/services/platform.service';
import { SeoService } from '../../../../core/services/seo.service';
import type { ApiProduct } from '../../../../core/models/catalog.model';
import { MAX_COMPARE_PRODUCTS } from '../../models/comparison.models';
import { ComparisonDifferences } from '../../components/comparison-differences/comparison-differences';
import { ComparisonTable } from '../../components/comparison-table/comparison-table';
import { ComparisonService } from '../../services/comparison.service';

@Component({
  selector: 'app-comparison-page',
  standalone: true,
  imports: [RouterLink, ComparisonDifferences, ComparisonTable],
  templateUrl: './comparison-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonPage implements OnInit {
  protected readonly comparisonService = inject(ComparisonService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);

  protected readonly maxProducts = MAX_COMPARE_PRODUCTS;
  protected readonly highlightDifferences = signal<boolean>(true);
  protected readonly showDifferencesOnly = signal<boolean>(false);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Compare Products',
      description:
        'Compare selected products side by side by specifications, pricing, and ratings.',
      canonicalPath: '/compare',
      robots: 'noindex, follow',
    });

    if (this.platformService.isBrowser && this.comparisonService.compareCount() > 0) {
      this.comparisonService.loadComparison().subscribe();
    }
  }

  protected onToggleHighlight(value: boolean): void {
    this.highlightDifferences.set(value);
  }

  protected onToggleDifferencesOnly(value: boolean): void {
    this.showDifferencesOnly.set(value);
  }

  protected onRemoveProduct(product: ApiProduct): void {
    this.comparisonService.removeProduct(product.id, product.name);
  }

  protected onClearAll(): void {
    this.comparisonService.clearAll();
  }

  protected onRetry(): void {
    this.comparisonService.loadComparison().subscribe();
  }
}
