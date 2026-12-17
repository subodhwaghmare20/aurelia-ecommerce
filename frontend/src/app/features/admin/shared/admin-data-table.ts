import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type {
  ReportColumnDefinition,
  ReportPaginationMeta,
  ReportRowRecord,
  ReportSortOrder,
} from '../models/admin-analytics.models';
import { AdminEmptyStateComponent } from './admin-empty-state';

@Component({
  selector: 'app-admin-data-table',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, AdminEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-table-shell">
      @if (loading()) {
        <div class="admin-table-loading" role="status" aria-live="polite">Loading table rows…</div>
      } @else if (rows().length === 0) {
        <app-admin-empty-state [title]="emptyTitle()" [description]="emptyDescription()" />
      } @else {
        <div class="admin-table-scroll">
          <table class="admin-table">
            <thead>
              <tr>
                @for (col of columns(); track col.key) {
                  <th scope="col">
                    @if (sortable()) {
                      <button
                        type="button"
                        class="admin-table__sort-btn"
                        (click)="onSortColumn(col.key)"
                      >
                        <span>{{ col.label }}</span>
                        @if (sortBy() === col.key) {
                          <span aria-hidden="true">{{ sortOrder() === 'asc' ? '↑' : '↓' }}</span>
                        }
                      </button>
                    } @else {
                      {{ col.label }}
                    }
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track $index) {
                <tr>
                  @for (col of columns(); track col.key) {
                    <td>
                      @switch (col.format) {
                        @case ('currency') {
                          {{ asNumber(row[col.key]) | currency: 'INR' : 'symbol' : '1.0-2' }}
                        }
                        @case ('number') {
                          {{ asNumber(row[col.key]) | number: '1.0-2' }}
                        }
                        @case ('date') {
                          @if (row[col.key]) {
                            {{ asString(row[col.key]) | date: 'mediumDate' }}
                          } @else {
                            —
                          }
                        }
                        @case ('status') {
                          <span
                            class="admin-status-pill"
                            [attr.data-status]="asString(row[col.key])"
                          >
                            {{ formatStatus(asString(row[col.key])) }}
                          </span>
                        }
                        @default {
                          {{ row[col.key] ?? '—' }}
                        }
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (pagination(); as pageMeta) {
          <nav class="admin-table-pagination" aria-label="Report pagination">
            <span class="admin-table-pagination__info">
              Page {{ pageMeta.currentPage }} of {{ pageMeta.totalPages }} ·
              {{ pageMeta.totalProducts }} total records
            </span>
            <div class="admin-table-pagination__actions">
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="!pageMeta.hasPreviousPage"
                (click)="pageChange.emit(pageMeta.currentPage - 1)"
              >
                Previous
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--secondary"
                [disabled]="!pageMeta.hasNextPage"
                (click)="pageChange.emit(pageMeta.currentPage + 1)"
              >
                Next
              </button>
            </div>
          </nav>
        }
      }
    </div>
  `,
})
export class AdminDataTableComponent {
  public readonly columns = input.required<readonly ReportColumnDefinition[]>();
  public readonly rows = input.required<readonly ReportRowRecord[]>();
  public readonly pagination = input<ReportPaginationMeta | null>(null);
  public readonly loading = input<boolean>(false);
  public readonly sortable = input<boolean>(false);
  public readonly sortBy = input<string>('');
  public readonly sortOrder = input<ReportSortOrder>('desc');
  public readonly emptyTitle = input<string>('No matching records');
  public readonly emptyDescription = input<string>(
    'Try widening the date range or clearing filters.',
  );

  public readonly sortChange = output<{ sortBy: string; sortOrder: ReportSortOrder }>();
  public readonly pageChange = output<number>();

  protected onSortColumn(key: string): void {
    const nextOrder: ReportSortOrder =
      this.sortBy() === key && this.sortOrder() === 'desc' ? 'asc' : 'desc';
    this.sortChange.emit({ sortBy: key, sortOrder: nextOrder });
  }

  protected asNumber(value: string | number | boolean | null | undefined): number {
    return typeof value === 'number' ? value : Number(value ?? 0);
  }

  protected asString(value: string | number | boolean | null | undefined): string {
    return value === null || value === undefined ? '' : String(value);
  }

  protected formatStatus(raw: string): string {
    return raw.replaceAll('_', ' ');
  }
}
