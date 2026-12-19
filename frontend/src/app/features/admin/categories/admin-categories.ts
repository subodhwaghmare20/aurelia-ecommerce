import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../layout/admin-layout';
import { AdminStatCardComponent } from '../shared/admin-stat-card';
import type {
  AdminCategory,
  AdminCategoryListResponse,
  CatalogStatus,
} from '../catalog/models/admin-catalog.model';
import { AdminCatalogService } from '../catalog/services/admin-catalog.service';

interface FlattenedCategoryNode {
  readonly category: AdminCategory;
  readonly depth: number;
  readonly siblingIds: readonly string[];
  readonly indexInSiblings: number;
}

@Component({
  selector: 'app-admin-categories-page',
  standalone: true,
  imports: [FormsModule, AdminLayoutComponent, AdminStatCardComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Catalog"
      pageTitle="Category Management"
      pageSubtitle="Organize hierarchical catalog taxonomy, display order, SEO metadata, and safe archiving."
    >
      <div class="admin-toolbar">
        <div class="admin-toolbar__filters">
          <input
            type="search"
            class="admin-input"
            placeholder="Search categories or slug…"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            (keyup.enter)="loadCategories()"
            aria-label="Search categories"
          />
          <select
            class="admin-select"
            [ngModel]="statusFilter()"
            (ngModelChange)="onStatusFilterChange($event)"
            aria-label="Filter by category status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <label class="admin-checkbox-inline">
            <input
              type="checkbox"
              [ngModel]="includeArchived()"
              (ngModelChange)="onArchivedToggle($event)"
            />
            <span>Include Archived</span>
          </label>
          <button type="button" class="admin-btn admin-btn--secondary" (click)="loadCategories()">
            Apply
          </button>
          @if (search().trim() || statusFilter() !== 'all' || includeArchived()) {
            <button type="button" class="admin-btn admin-btn--ghost" (click)="resetFilters()">
              Clear
            </button>
          }
        </div>

        <div class="admin-toolbar__actions">
          <button
            *appHasPermission="['categories:create', 'categories:manage']; mode: 'any'"
            type="button"
            class="admin-btn admin-btn--primary"
            (click)="openCreateModal()"
          >
            + New Category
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
        <section class="admin-kpi-grid" aria-label="Category summary metrics">
          <app-admin-stat-card
            label="Active + Inactive"
            [value]="result.summary.total"
            hint="Non-archived categories"
          />
          <app-admin-stat-card
            label="Active Categories"
            [value]="result.summary.active"
            tone="success"
          />
          <app-admin-stat-card
            label="Root Categories"
            [value]="result.summary.rootCount"
            tone="accent"
          />
          <app-admin-stat-card label="Archived" [value]="result.summary.archived" />
        </section>

        <section class="admin-panel" aria-label="Category hierarchy table">
          @if (loading()) {
            <div class="admin-table-loading" role="status" aria-live="polite">
              Loading categories…
            </div>
          } @else if (orderedRows().length === 0) {
            <div class="admin-empty-state">
              <span class="admin-empty-state__icon" aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                >
                  <rect x="3" y="4" width="7" height="7" rx="1" />
                  <rect x="14" y="4" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                  <path d="M6.5 11v6.5H14" />
                </svg>
              </span>
              <h2 class="admin-empty-state__title">No categories match your current filters.</h2>
              <p class="admin-empty-state__desc">
                Adjust your search or status filters, or add a new category to organize your
                catalog.
              </p>
              <div class="admin-row-actions">
                @if (search().trim() || statusFilter() !== 'all' || includeArchived()) {
                  <button
                    type="button"
                    class="admin-btn admin-btn--secondary"
                    (click)="resetFilters()"
                  >
                    Clear Filters
                  </button>
                }
                <button
                  *appHasPermission="['categories:create', 'categories:manage']; mode: 'any'"
                  type="button"
                  class="admin-btn admin-btn--primary"
                  (click)="openCreateModal()"
                >
                  + New Category
                </button>
              </div>
            </div>
          } @else {
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Category Hierarchy</th>
                    <th>Slug</th>
                    <th>Products</th>
                    <th>Children</th>
                    <th>Order</th>
                    <th>Status</th>
                    <th>Media</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of orderedRows(); track row.category.id) {
                    <tr>
                      <td>
                        <div class="admin-tree-cell" [style.padding-left.px]="row.depth * 22">
                          @if (row.depth > 0) {
                            <span class="admin-tree-branch" aria-hidden="true">↳</span>
                          }
                          <img
                            [src]="row.category.image.url"
                            [alt]="row.category.image.alt"
                            class="admin-thumb-sm"
                          />
                          <div>
                            <strong>{{ row.category.name }}</strong>
                            @if (row.category.parentCategoryName) {
                              <div class="admin-muted admin-text-xs">
                                Under: {{ row.category.parentCategoryName }}
                              </div>
                            }
                          </div>
                        </div>
                      </td>
                      <td>
                        <code>{{ row.category.slug }}</code>
                      </td>
                      <td>{{ row.category.productCount }}</td>
                      <td>{{ row.category.directChildCount }}</td>
                      <td>
                        <div class="admin-row-actions">
                          <span>{{ row.category.displayOrder }}</span>
                          <ng-container
                            *appHasPermission="
                              ['categories:update', 'categories:manage'];
                              mode: 'any'
                            "
                          >
                            <button
                              type="button"
                              class="admin-btn admin-btn--sm admin-btn--secondary"
                              [disabled]="row.indexInSiblings === 0 || saving()"
                              aria-label="Move category up"
                              (click)="moveSibling(row, -1)"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              class="admin-btn admin-btn--sm admin-btn--secondary"
                              [disabled]="
                                row.indexInSiblings >= row.siblingIds.length - 1 || saving()
                              "
                              aria-label="Move category down"
                              (click)="moveSibling(row, 1)"
                            >
                              ↓
                            </button>
                          </ng-container>
                        </div>
                      </td>
                      <td>
                        @if (row.category.isArchived) {
                          <span class="admin-badge">Archived</span>
                        } @else if (row.category.status === 'active') {
                          <span class="admin-badge admin-badge--success">Active</span>
                        } @else {
                          <span class="admin-badge admin-badge--warning">Inactive</span>
                        }
                      </td>
                      <td>
                        <div
                          *appHasPermission="
                            ['categories:update', 'categories:manage'];
                            mode: 'any'
                          "
                          class="admin-row-actions"
                        >
                          <label
                            class="admin-btn admin-btn--sm admin-btn--secondary admin-file-btn"
                          >
                            Icon
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              hidden
                              (change)="onUploadMedia(row.category.id, 'image', $event)"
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
                              (change)="onUploadMedia(row.category.id, 'banner', $event)"
                            />
                          </label>
                        </div>
                      </td>
                      <td>
                        <div class="admin-row-actions">
                          <button
                            *appHasPermission="
                              ['categories:update', 'categories:manage'];
                              mode: 'any'
                            "
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            (click)="openEditModal(row.category)"
                          >
                            Edit
                          </button>
                          <button
                            *appHasPermission="
                              ['categories:update', 'categories:manage'];
                              mode: 'any'
                            "
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--secondary"
                            [disabled]="row.category.isArchived || saving()"
                            (click)="toggleStatus(row.category)"
                          >
                            {{ row.category.status === 'active' ? 'Deactivate' : 'Activate' }}
                          </button>
                          <button
                            *appHasPermission="
                              ['categories:delete', 'categories:manage'];
                              mode: 'any'
                            "
                            type="button"
                            class="admin-btn admin-btn--sm admin-btn--danger-ghost"
                            (click)="deleteTarget.set(row.category); reassignTargetId.set('')"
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
          }
        </section>
      }

      @if (formModalOpen()) {
        <div
          class="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Category editor"
        >
          <div class="admin-modal admin-modal--wide">
            <h3>{{ editingCategory() ? 'Edit Category' : 'Create Category' }}</h3>
            <div class="admin-form-grid">
              <label class="admin-field">
                <span>Name *</span>
                <input
                  type="text"
                  class="admin-input"
                  [(ngModel)]="formState.name"
                  placeholder="e.g. Smart Wearables"
                />
              </label>
              <label class="admin-field">
                <span>Slug (auto-generated if blank)</span>
                <input
                  type="text"
                  class="admin-input"
                  [(ngModel)]="formState.slug"
                  placeholder="smart-wearables"
                />
              </label>
              <label class="admin-field">
                <span>Parent Category</span>
                <select class="admin-select" [(ngModel)]="formState.parentCategoryId">
                  <option value="">None (Root Category)</option>
                  @for (opt of parentCandidates(); track opt.id) {
                    <option [value]="opt.id">{{ opt.name }}</option>
                  }
                </select>
              </label>
              <label class="admin-field">
                <span>Display Order</span>
                <input
                  type="number"
                  min="0"
                  class="admin-input"
                  [(ngModel)]="formState.displayOrder"
                />
              </label>
              <label class="admin-field">
                <span>Status</span>
                <select class="admin-select" [(ngModel)]="formState.status">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <label class="admin-field">
                <span>SEO Title</span>
                <input type="text" class="admin-input" [(ngModel)]="formState.seoTitle" />
              </label>
            </div>
            <label class="admin-field">
              <span>Description</span>
              <textarea rows="2" class="admin-input" [(ngModel)]="formState.description"></textarea>
            </label>
            <label class="admin-field">
              <span>SEO Description</span>
              <textarea
                rows="2"
                class="admin-input"
                [(ngModel)]="formState.seoDescription"
              ></textarea>
            </label>
            <div class="admin-modal__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                (click)="closeFormModal()"
              >
                Cancel
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--primary"
                [disabled]="saving() || !formState.name.trim()"
                (click)="submitForm()"
              >
                {{ saving() ? 'Saving…' : editingCategory() ? 'Save Changes' : 'Create Category' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (deleteTarget(); as target) {
        <div
          class="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Remove category"
        >
          <div class="admin-modal">
            <h3>Remove "{{ target.name }}"</h3>
            <p class="admin-muted">
              Attached items: <strong>{{ target.directChildCount }}</strong> child categories and
              <strong>{{ target.productCount }}</strong> products.
            </p>
            @if (target.directChildCount > 0 || target.productCount > 0) {
              <label class="admin-field">
                <span>Reassign children &amp; products before permanent deletion (optional)</span>
                <select
                  class="admin-select"
                  [ngModel]="reassignTargetId()"
                  (ngModelChange)="reassignTargetId.set($event)"
                >
                  <option value="">-- Select replacement category --</option>
                  @for (opt of reassignmentCandidates(target.id); track opt.id) {
                    <option [value]="opt.id">{{ opt.name }}</option>
                  }
                </select>
              </label>
            }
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
                [disabled]="saving()"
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
export class AdminCategoriesPage implements OnInit {
  private readonly catalogService = inject(AdminCatalogService);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  protected readonly data = signal<AdminCategoryListResponse | null>(null);

  protected readonly search = signal('');
  protected readonly statusFilter = signal<'all' | 'active' | 'inactive'>('all');
  protected readonly includeArchived = signal(false);

  protected readonly formModalOpen = signal(false);
  protected readonly editingCategory = signal<AdminCategory | null>(null);
  protected readonly deleteTarget = signal<AdminCategory | null>(null);
  protected readonly reassignTargetId = signal('');

  protected formState: {
    name: string;
    slug: string;
    description: string;
    parentCategoryId: string;
    status: CatalogStatus;
    displayOrder: number;
    seoTitle: string;
    seoDescription: string;
  } = this.emptyForm();

  protected readonly orderedRows = computed<readonly FlattenedCategoryNode[]>(() => {
    const result = this.data();
    if (!result) return [];
    const out: FlattenedCategoryNode[] = [];
    const walk = (nodes: readonly AdminCategory[], depth: number): void => {
      const siblingIds = nodes.map((n) => n.id);
      nodes.forEach((category, idx) => {
        out.push({ category, depth, siblingIds, indexInSiblings: idx });
        if (category.subcategories?.length) {
          walk(category.subcategories, depth + 1);
        }
      });
    };
    walk(result.tree, 0);
    return out;
  });

  protected readonly parentCandidates = computed(() => {
    const flat = this.data()?.flat ?? [];
    const editingId = this.editingCategory()?.id ?? null;
    return flat.filter((c) => !c.isArchived && c.id !== editingId);
  });

  public ngOnInit(): void {
    this.loadCategories();
  }

  protected loadCategories(): void {
    this.loading.set(true);
    this.error.set(null);
    this.catalogService
      .listCategories({
        search: this.search(),
        status: this.statusFilter(),
        includeArchived: this.includeArchived(),
      })
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Failed to load categories.');
          this.loading.set(false);
        },
      });
  }

  protected onStatusFilterChange(status: 'all' | 'active' | 'inactive'): void {
    this.statusFilter.set(status);
    this.loadCategories();
  }

  protected onArchivedToggle(checked: boolean): void {
    this.includeArchived.set(checked);
    this.loadCategories();
  }

  protected resetFilters(): void {
    this.search.set('');
    this.statusFilter.set('all');
    this.includeArchived.set(false);
    this.loadCategories();
  }

  protected reassignmentCandidates(excludingId: string): readonly AdminCategory[] {
    return (this.data()?.flat ?? []).filter((c) => !c.isArchived && c.id !== excludingId);
  }

  protected openCreateModal(): void {
    this.editingCategory.set(null);
    this.formState = this.emptyForm();
    this.formModalOpen.set(true);
  }

  protected openEditModal(category: AdminCategory): void {
    this.editingCategory.set(category);
    this.formState = {
      name: category.name,
      slug: category.slug,
      description: category.description,
      parentCategoryId: category.parentCategoryId ?? '',
      status: category.status,
      displayOrder: category.displayOrder,
      seoTitle: category.seo.title,
      seoDescription: category.seo.description,
    };
    this.formModalOpen.set(true);
  }

  protected closeFormModal(): void {
    this.formModalOpen.set(false);
    this.editingCategory.set(null);
  }

  protected submitForm(): void {
    this.saving.set(true);
    this.error.set(null);
    this.feedback.set(null);

    const payload = {
      name: this.formState.name.trim(),
      ...(this.formState.slug.trim() ? { slug: this.formState.slug.trim().toLowerCase() } : {}),
      description: this.formState.description.trim(),
      parentCategoryId: this.formState.parentCategoryId || null,
      status: this.formState.status,
      displayOrder: Number(this.formState.displayOrder) || 0,
      seo: {
        title: this.formState.seoTitle.trim() || this.formState.name.trim(),
        description: this.formState.seoDescription.trim() || this.formState.description.trim(),
      },
    };

    const editing = this.editingCategory();
    const request$ = editing
      ? this.catalogService.updateCategory(editing.id, payload)
      : this.catalogService.createCategory(payload);

    request$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.closeFormModal();
        this.feedback.set(`Category "${saved.name}" saved successfully.`);
        this.loadCategories();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed to save category.');
      },
    });
  }

  protected toggleStatus(category: AdminCategory): void {
    this.saving.set(true);
    this.error.set(null);
    const nextStatus: CatalogStatus = category.status === 'active' ? 'inactive' : 'active';
    this.catalogService.updateCategory(category.id, { status: nextStatus }).subscribe({
      next: () => {
        this.saving.set(false);
        this.feedback.set(`Category "${category.name}" marked ${nextStatus}.`);
        this.loadCategories();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed updating category status.');
      },
    });
  }

  protected moveSibling(row: FlattenedCategoryNode, delta: -1 | 1): void {
    const swapIdx = row.indexInSiblings + delta;
    if (swapIdx < 0 || swapIdx >= row.siblingIds.length) return;
    const reorderedIds = [...row.siblingIds];
    const [moved] = reorderedIds.splice(row.indexInSiblings, 1);
    if (!moved) return;
    reorderedIds.splice(swapIdx, 0, moved);

    const items = reorderedIds.map((id, idx) => ({ id, displayOrder: idx }));
    this.saving.set(true);
    this.catalogService.reorderCategories(items).subscribe({
      next: () => {
        this.saving.set(false);
        this.loadCategories();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed reordering categories.');
      },
    });
  }

  protected onUploadMedia(categoryId: string, target: 'image' | 'banner', event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    this.saving.set(true);
    this.error.set(null);
    this.catalogService.uploadCategoryMedia(categoryId, target, file).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.feedback.set(`Uploaded ${target} for "${updated.name}".`);
        if (input) input.value = '';
        this.loadCategories();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed uploading category image.');
        if (input) input.value = '';
      },
    });
  }

  protected confirmDelete(categoryId: string, mode: 'archive' | 'delete'): void {
    this.saving.set(true);
    this.error.set(null);
    this.catalogService
      .deleteCategory(categoryId, {
        mode,
        reassignToCategoryId: this.reassignTargetId() || null,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.deleteTarget.set(null);
          this.feedback.set(
            res.mode === 'archive' ? 'Category archived safely.' : 'Category permanently deleted.',
          );
          this.loadCategories();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'Unable to remove category.');
        },
      });
  }

  private emptyForm() {
    return {
      name: '',
      slug: '',
      description: '',
      parentCategoryId: '',
      status: 'active' as CatalogStatus,
      displayOrder: 0,
      seoTitle: '',
      seoDescription: '',
    };
  }
}
