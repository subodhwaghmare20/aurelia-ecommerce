import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { SeoService } from '../../../../../core/services/seo.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { ProductFormComponent } from '../../components/product-form/product-form';
import type { UnsavedChangesAware } from '../../guards/unsaved-product-changes.guard';
import type { AdminProductWritePayload, QueuedLocalImage } from '../../models/admin-product.model';
import { AdminProductService } from '../../services/admin-product.service';
import { ProductImageService } from '../../services/product-image.service';

@Component({
  selector: 'app-admin-product-create-page',
  standalone: true,
  imports: [RouterLink, AdminLayoutComponent, ProductFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Products" pageTitle="Create Catalog Product">
      <div class="admin-page">
        <div class="admin-page__intro">
          <a routerLink="/admin/products" class="admin-btn admin-btn--secondary">
            ← Back to Products
          </a>
        </div>

        <app-product-form
          [saving]="saving()"
          [submitError]="submitError()"
          (queuedImagesChanged)="queuedImages.set($event)"
          (formSubmit)="handleCreate($event)"
        />
      </div>
    </app-admin-layout>
  `,
})
export class AdminProductCreatePage implements UnsavedChangesAware {
  private readonly productService = inject(AdminProductService);
  private readonly imageService = inject(ProductImageService);
  private readonly seoService = inject(SeoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly formComp = viewChild(ProductFormComponent);

  protected readonly saving = signal<boolean>(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly queuedImages = signal<readonly QueuedLocalImage[]>([]);

  constructor() {
    this.seoService.updateMetadata({
      title: 'Create Product | Admin',
      description: 'Add a new product to Aurelia Commerce.',
      canonicalPath: '/admin/products/create',
      robots: 'noindex, nofollow',
    });
  }

  public hasUnsavedChanges(): boolean {
    return this.formComp()?.hasUnsavedChanges() ?? false;
  }

  protected async handleCreate(payload: AdminProductWritePayload): Promise<void> {
    this.saving.set(true);
    this.submitError.set(null);

    const queued = [...this.queuedImages()];
    const wantsPublished = payload.publicationStatus === 'published';

    // If new local files need uploading first, save safely as draft so image validation succeeds after upload
    const initialPayload: AdminProductWritePayload =
      wantsPublished && queued.length > 0
        ? { ...payload, status: 'draft', publicationStatus: 'unpublished' }
        : payload;

    this.productService
      .createProduct(initialPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (created) => {
          try {
            if (queued.length > 0) {
              await lastValueFrom(this.imageService.uploadImagesWithProgress(created.id, queued));
              if (wantsPublished) {
                await lastValueFrom(this.productService.updateStatus(created.id, 'publish'));
              }
            }
            this.formComp()?.markPristine();
            this.saving.set(false);
            void this.router.navigate(['/admin/products', created.id]);
          } catch (uploadErr: unknown) {
            this.saving.set(false);
            const msg =
              (uploadErr as { error?: { message?: string } })?.error?.message ??
              'Product saved as draft, but uploading attached images failed.';
            this.submitError.set(msg);
          }
        },
        error: (err: { error?: { message?: string } }) => {
          this.saving.set(false);
          this.submitError.set(err?.error?.message ?? 'Failed to create product.');
        },
      });
  }
}
