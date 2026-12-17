import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlatformService } from '../../../../../core/services/platform.service';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { ProductFormComponent } from '../../components/product-form/product-form';
import type { UnsavedChangesAware } from '../../guards/unsaved-product-changes.guard';
import type {
  AdminProductDetail,
  AdminProductWritePayload,
} from '../../models/admin-product.model';
import { AdminProductService } from '../../services/admin-product.service';

@Component({
  selector: 'app-admin-product-edit-page',
  standalone: true,
  imports: [RouterLink, AdminLayoutComponent, ProductFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Products" pageTitle="Edit Product">
      <div class="admin-page">
        <div class="admin-page__intro">
          <a routerLink="/admin/products" class="admin-btn admin-btn--secondary">
            ← Back to Products
          </a>
          @if (product(); as prod) {
            <a [routerLink]="['/admin/products', prod.id]" class="admin-btn admin-btn--ghost">
              Inspect Admin Summary →
            </a>
          }
        </div>

        @if (loading()) {
          <div class="admin-skeleton-card"></div>
        } @else if (loadError(); as err) {
          <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
        } @else if (product(); as prod) {
          <app-product-form
            [existingProduct]="prod"
            [saving]="saving()"
            [submitError]="submitError()"
            (reloadRequested)="loadProduct(prod.id)"
            (formSubmit)="handleUpdate(prod.id, $event)"
          />
        }
      </div>
    </app-admin-layout>
  `,
})
export class AdminProductEditPage implements OnInit, UnsavedChangesAware {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(AdminProductService);
  private readonly platformService = inject(PlatformService);
  private readonly seoService = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly formComp = viewChild(ProductFormComponent);

  protected readonly product = signal<AdminProductDetail | null>(null);
  protected readonly loading = signal<boolean>(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal<boolean>(false);
  protected readonly submitError = signal<string | null>(null);

  public ngOnInit(): void {
    this.seoService.updateMetadata({
      title: 'Edit Product | Admin',
      description: 'Edit existing catalog product.',
      canonicalPath: '/admin/products',
      robots: 'noindex, nofollow',
    });

    const id = this.route.snapshot.paramMap.get('productId') ?? '';
    if (this.platformService.isBrowser && id) {
      this.loadProduct(id);
    }
  }

  public hasUnsavedChanges(): boolean {
    return this.formComp()?.hasUnsavedChanges() ?? false;
  }

  protected loadProduct(id: string): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.productService
      .getProductById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.product.set(data);
          this.loading.set(false);
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading.set(false);
          this.loadError.set(err?.error?.message ?? 'Product could not be loaded.');
        },
      });
  }

  protected handleUpdate(productId: string, payload: AdminProductWritePayload): void {
    this.saving.set(true);
    this.submitError.set(null);

    this.productService
      .updateProduct(productId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.formComp()?.markPristine();
          this.product.set(updated);
          this.saving.set(false);
          void this.router.navigate(['/admin/products', updated.id]);
        },
        error: (err: { error?: { message?: string } }) => {
          this.saving.set(false);
          this.submitError.set(err?.error?.message ?? 'Failed to save product updates.');
        },
      });
  }
}
