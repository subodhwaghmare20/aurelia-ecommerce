import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../layout/admin-layout';
import { AdminStatCardComponent } from '../shared/admin-stat-card';
import type {
  AdminBrand,
  AdminBrandListResponse,
  CatalogStatus,
} from '../catalog/models/admin-catalog.model';
import { AdminCatalogService } from '../catalog/services/admin-catalog.service';

@Component({
  selector: 'app-admin-brands-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, AdminStatCardComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Catalog"
      pageTitle="Brand Management"
      pageSubtitle="Manage brand profiles, logos, origin metadata, and product associations cleanly."
    >
      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search brand, slug, or country…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="page.set(1); loadBrands()"
            aria-label="Search brands"
          />
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event); page.set(1); loadBrands()"
            aria-label="Filter by brand status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <label class="admin-checkbox-inline">
            <input
              type="checkbox"
              [ngModel]="includeArchived()"
              (ngModelChange)="includeArchived.set($event); page.set(1); loadBrands()"
            />
            <span>Include Archived</span>
          </label>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            (click)="page.set(1); loadBrands()"
          >
            Search
          </button>
        </div>

        <div class="admin-toolbar__actions">
          <button
            *appHasPermission="['brands:create', 'brands:manage']; mode: 'any'"
            type="button"
            class="admin-btn admin-btn--primary"
            (click)="openCreateModal()"
          >
            + New Brand
          </button>
        </div>
      </div>

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (data(); as result) {
        <section class="admin-kpi-grid" aria-label="Brand summary metrics">
          <app-admin-stat-card label="Active + Inactive" [value]="result.summary.total" />
          <app-admin-stat-card
            label="Active Brands"
            [value]="result.summary.active"
            tone="success"
          />
          <app-admin-stat-card
            label="Inactive Brands"
            [value]="result.summary.inactive"
            tone="warning"
          />
          <app-admin-stat-card label="Archived" [value]="result.summary.archived" />
        </section>

        <section class="admin-panel">
          @if (loading()) {
            <div class="admin-table-loading" role="status" aria-live="polite">Loading brands…</div>
          } @else if (result.brands.length === 0) {
            <div class="admin-empty-state">
              <h2 class="admin-empty-state__title">No brands found for the current filters.</h2>
              <p class="admin-empty-state__desc">
                Try another search term or add a new brand profile.
              </p>
            </div>
          } @else {
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th>Slug</th>
                    <th>Origin</th>
                    <th>Products</th>
                    <th>Status</th>
                    <th>Media</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (brand of result.brands; track brand.id) {
                    <tr>
                      <td>
                        <div class="admin-tree-cell">
                          @if (brand.logoUrl) {
                            <img [src]="brand.logoUrl" [alt]="brand.name" class="admin-thumb-sm" />
                          }
                          <div>
                            <strong>{{ brand.name }}</strong>
                            @if (brand.website) {
                              <div class="admin-muted admin-text-xs">{{ brand.website }}</div>
                            }
                          </div>
                        </div>
                      </td>
                      <td>
                        <code>{{ brand.slug }}</code>
                      </td>
                      <td>{{ brand.countryOfOrigin || 'India' }}</td>
                      <td>{{ brand.productCount }}</td>
                      <td>
                        @if (brand.isArchived) {
                          <span class="admin-badge">Archived</span>
                        } @else if (brand.status === 'active') {
                          <span class="admin-badge admin-badge--success">Active</span>
                        } @else {
                          <span class="admin-badge admin-badge--warning">Inactive</span>
                        }
                      </td>
                      <td>
                        <div
                          *appHasPermission="['brands:update', 'brands:manage']; mode: 'any'"
                          class="admin-row-actions"
                        >
                          <label
                            class="admin-btn admin-btn--sm admin-btn--secondary admin-file-btn"
                          >
                            Logo
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              hidden
                              (change)="onUploadMedia(brand.id, 'logo', $event)"
                            />
                          </label>
                          <label
                            class="admin-btn admin-btn--sm admin-btn--secondary admin-file-btn"
                          >
                            Banner
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              hidden
                              (change)="onUploadMedia(brand.id, 'banner', $event)"
                            />
                          </label>
                        </div>
                      </td>
                      <td>
                        <div class="admin-row-actions">
                          <button
                            *appHasPermission="['brands:update', 'brands:manage']; mode: 'any'"
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            (click)="openEditModal(brand)"
                          >
                            Edit
                          </button>
                          <button
                            *appHasPermission="['brands:update', 'brands:manage']; mode: 'any'"
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            [disabled]="brand.isArchived || saving()"
                            (click)="toggleStatus(brand)"
                          >
                            {{ brand.status === 'active' ? 'Deactivate' : 'Activate' }}
                          </button>
                          <button
                            *appHasPermission="['brands:delete', 'brands:manage']; mode: 'any'"
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--danger-ghost"
                            (click)="deleteTarget.set(brand)"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <div class="admin-pagination">
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="result.pagination.page <= 1"
                (click)="page.set(result.pagination.page - 1); loadBrands()"
              >
                Previous
              </button>
              <span class="admin-muted">
                Page {{ result.pagination.page }} of {{ result.pagination.totalPages }}
              </span>
              <button
                type="button"
                class="admin-btn admin-btn--sm admin-btn--secondary"
                [disabled]="result.pagination.page >= result.pagination.totalPages"
                (click)="page.set(result.pagination.page + 1); loadBrands()"
              >
                Next
              </button>
            </div>
          }
        </section>
      }

      @if (formModalOpen()) {
        <div class="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Brand editor">
          <div class="admin-modal admin-modal--wide">
            <h3>{{ editingBrand() ? 'Edit Brand' : 'Create Brand' }}</h3>
            <div class="admin-form-grid">
              <label class="admin-field">
                <span>Brand Name *</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.name" />
              </label>
              <label class="admin-field">
                <span>Slug (optional)</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.slug" />
              </label>
              <label class="admin-field">
                <span>Country of Origin</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.countryOfOrigin" />
              </label>
              <label class="admin-field">
                <span>Website URL</span>
                <input
                  type="url"
                  class="admin-input"
                  [(ngModel)]="formState.website"
                  placeholder="https://example.com"
                />
              </label>
              <label class="admin-field">
                <span>Logo URL</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.logoUrl" />
              </label>
              <label class="admin-field">
                <span>Status</span>
                <select class="admin-select" [(ngModel)]="formState.status">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            <label class="admin-field">
              <span>Description</span>
              <textarea rows="2" class="admin-input" [(ngModel)]="formState.description"></textarea>
            </label>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="formModalOpen.set(false)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--primary"
                [disabled]="saving() || !formState.name.trim()"
                (click)="submitForm()"
              >
                {{ saving() ? 'Saving…' : editingBrand() ? 'Save Changes' : 'Create Brand' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (deleteTarget(); as target) {
        <div class="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Remove brand">
          <div class="admin-modal">
            <h3>Remove "{{ target.name }}"</h3>
            <p class="admin-muted">
              Associated products: <strong>{{ target.productCount }}</strong>. Archiving hides this
              brand from customer filters while preserving existing product and order history.
            </p>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="deleteTarget.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="saving()"
                (click)="confirmDelete(target.id, 'archive')"
              >
                Archive Safely
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--danger"
                [disabled]="saving() || target.productCount > 0"
                (click)="confirmDelete(target.id, 'delete')"
              >
                Permanent Delete
              </button>
            </div>
          </div>
        </div>
      }
    </app-admin-layout>
  `,
})
export class AdminBrandsPage implements OnInit {
  private readonly catalogService = inject(AdminCatalogService);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly data = signal<AdminBrandListResponse | null>(null);

  protected readonly search = signal('');
  protected readonly statusFilter = signal<'all' | 'active' | 'inactive'>('all');
  protected readonly includeArchived = signal(false);
  protected readonly page = signal(1);

  protected readonly formModalOpen = signal(false);
  protected readonly editingBrand = signal<AdminBrand | null>(null);
  protected readonly deleteTarget = signal<AdminBrand | null>(null);

  protected formState = this.emptyForm();

  public ngOnInit(): void {
    this.loadBrands();
  }

  protected loadBrands(): void {
    this.loading.set(true);
    this.error.set(null);
    this.catalogService
      .listBrands({
        search: this.search(),
        status: this.statusFilter(),
        includeArchived: this.includeArchived(),
        page: this.page(),
        limit: 20,
      })
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed loading brands.');
          this.loading.set(false);
        },
      });
  }

  protected openCreateModal(): void {
    this.editingBrand.set(null);
    this.formState = this.emptyForm();
    this.formModalOpen.set(true);
  }

  protected openEditModal(brand: AdminBrand): void {
    this.editingBrand.set(brand);
    this.formState = {
      name: brand.name,
      slug: brand.slug,
      description: brand.description,
      countryOfOrigin: brand.countryOfOrigin,
      website: brand.website,
      logoUrl: brand.logoUrl,
      status: brand.status,
      displayOrder: brand.displayOrder,
    };
    this.formModalOpen.set(true);
  }

  protected submitForm(): void {
    this.saving.set(true);
    this.error.set(null);
    this.feedback.set(null);

    const payload = {
      name: this.formState.name.trim(),
      ...(this.formState.slug.trim() ? { slug: this.formState.slug.trim().toLowerCase() } : {}),
      description: this.formState.description.trim(),
      countryOfOrigin: this.formState.countryOfOrigin.trim() || 'India',
      website: this.formState.website.trim(),
      logoUrl: this.formState.logoUrl.trim(),
      status: this.formState.status,
      displayOrder: Number(this.formState.displayOrder) || 0,
    };

    const editing = this.editingBrand();
    const request$ = editing
      ? this.catalogService.updateBrand(editing.id, payload)
      : this.catalogService.createBrand(payload);

    request$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.formModalOpen.set(false);
        this.feedback.set(`Brand "${saved.name}" saved.`);
        this.loadBrands();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed saving brand.');
      },
    });
  }

  protected toggleStatus(brand: AdminBrand): void {
    const nextStatus: CatalogStatus = brand.status === 'active' ? 'inactive' : 'active';
    this.saving.set(true);
    this.catalogService.updateBrand(brand.id, { status: nextStatus }).subscribe({
      next: () => {
        this.saving.set(false);
        this.feedback.set(`Brand "${brand.name}" marked ${nextStatus}.`);
        this.loadBrands();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed updating brand status.');
      },
    });
  }

  protected onUploadMedia(brandId: string, target: 'logo' | 'banner', event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    this.saving.set(true);
    this.catalogService.uploadBrandMedia(brandId, target, file).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.feedback.set(`Uploaded ${target} for "${updated.name}".`);
        if (input) input.value = '';
        this.loadBrands();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed uploading brand media.');
        if (input) input.value = '';
      },
    });
  }

  protected confirmDelete(brandId: string, mode: 'archive' | 'delete'): void {
    this.saving.set(true);
    this.catalogService.deleteBrand(brandId, mode).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.deleteTarget.set(null);
        this.feedback.set(
          res.mode === 'archive' ? 'Brand archived safely.' : 'Brand permanently deleted.',
        );
        this.loadBrands();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Unable to remove brand.');
      },
    });
  }

  private emptyForm() {
    return {
      name: '',
      slug: '',
      description: '',
      countryOfOrigin: 'India',
      website: '',
      logoUrl: '',
      status: 'active' as CatalogStatus,
      displayOrder: 0,
    };
  }
}
