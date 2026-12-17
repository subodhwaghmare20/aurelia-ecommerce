import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  AnalyticsGranularity,
  DateRangeFilterState,
  DateRangePreset,
} from '../models/admin-analytics.models';

interface PresetOption {
  readonly value: DateRangePreset;
  readonly label: string;
}

const PRESET_OPTIONS: readonly PresetOption[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7d' },
  { value: '30d', label: 'Last 30d' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
];

@Component({
  selector: 'app-admin-date-filter',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-date-filter" aria-label="Date range and analytics filters">
      <div class="admin-date-filter__presets" role="group" aria-label="Quick date presets">
        @for (item of presets; track item.value) {
          <button
            type="button"
            class="admin-chip"
            [class.is-active]="selectedPreset() === item.value"
            [attr.aria-pressed]="selectedPreset() === item.value"
            (click)="selectPreset(item.value)"
          >
            {{ item.label }}
          </button>
        }
      </div>

      <div class="admin-date-filter__controls">
        @if (selectedPreset() === 'custom') {
          <div class="admin-date-filter__custom">
            <label class="admin-field-inline">
              <span>From</span>
              <input
                type="date"
                [ngModel]="customStart()"
                (ngModelChange)="customStart.set($event)"
                aria-label="Custom start date"
              />
            </label>
            <label class="admin-field-inline">
              <span>To</span>
              <input
                type="date"
                [ngModel]="customEnd()"
                (ngModelChange)="customEnd.set($event)"
                aria-label="Custom end date"
              />
            </label>
            <button type="button" class="admin-btn admin-btn--primary" (click)="applyCustomRange()">
              Apply Range
            </button>
          </div>
        }

        @if (showGranularity()) {
          <label class="admin-field-inline">
            <span>Group by</span>
            <select
              [ngModel]="selectedGranularity()"
              (ngModelChange)="onGranularityChange($event)"
              aria-label="Chart granularity"
            >
              <option value="">Auto</option>
              <option value="hour">Hourly</option>
              <option value="day">Daily</option>
              <option value="month">Monthly</option>
            </select>
          </label>
        }

        <label class="admin-toggle">
          <input
            type="checkbox"
            [checked]="includeTestPayments()"
            (change)="onIncludeTestChange($event)"
          />
          <span>Include test payments</span>
        </label>

        <button
          type="button"
          class="admin-btn admin-btn--ghost"
          [disabled]="loading()"
          (click)="refreshRequested.emit()"
          title="Bypass cache and refresh live database metrics"
        >
          {{ loading() ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>

      @if (validationError()) {
        <p class="admin-date-filter__error" role="alert">{{ validationError() }}</p>
      }
    </section>
  `,
})
export class AdminDateFilterComponent {
  public readonly filter = input.required<DateRangeFilterState>();
  public readonly loading = input<boolean>(false);
  public readonly showGranularity = input<boolean>(true);

  public readonly filterChange = output<DateRangeFilterState>();
  public readonly refreshRequested = output<void>();

  protected readonly presets = PRESET_OPTIONS;
  protected readonly selectedPreset = signal<DateRangePreset>('30d');
  protected readonly customStart = signal<string>('');
  protected readonly customEnd = signal<string>('');
  protected readonly selectedGranularity = signal<AnalyticsGranularity | ''>('');
  protected readonly includeTestPayments = signal<boolean>(true);
  protected readonly validationError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const f = this.filter();
      this.selectedPreset.set(f.preset);
      this.selectedGranularity.set(f.granularity ?? '');
      this.includeTestPayments.set(f.includeTest ?? true);
      if (f.startDate) {
        this.customStart.set(f.startDate.slice(0, 10));
      }
      if (f.endDate) {
        this.customEnd.set(f.endDate.slice(0, 10));
      }
    });
  }

  protected selectPreset(preset: DateRangePreset): void {
    this.validationError.set(null);
    this.selectedPreset.set(preset);
    if (preset === 'custom') {
      if (!this.customStart() || !this.customEnd()) {
        const now = new Date();
        const end = now.toISOString().slice(0, 10);
        const start = new Date(now.getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
        this.customStart.set(start);
        this.customEnd.set(end);
      }
      return;
    }

    this.filterChange.emit({
      ...this.filter(),
      preset,
      startDate: undefined,
      endDate: undefined,
      granularity: this.selectedGranularity() || undefined,
      includeTest: this.includeTestPayments(),
    });
  }

  protected applyCustomRange(): void {
    const start = this.customStart().trim();
    const end = this.customEnd().trim();
    if (!start || !end) {
      this.validationError.set('Please select both a start date and an end date.');
      return;
    }
    if (start > end) {
      this.validationError.set('Start date must be on or before the end date.');
      return;
    }
    const diffDays =
      Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86_400_000) + 1;
    if (diffDays > 366) {
      this.validationError.set('Custom date ranges cannot exceed 366 days.');
      return;
    }

    this.validationError.set(null);
    this.filterChange.emit({
      ...this.filter(),
      preset: 'custom',
      startDate: start,
      endDate: end,
      granularity: this.selectedGranularity() || undefined,
      includeTest: this.includeTestPayments(),
    });
  }

  protected onGranularityChange(value: string): void {
    const next = (value || undefined) as AnalyticsGranularity | undefined;
    this.selectedGranularity.set(next ?? '');
    this.filterChange.emit({
      ...this.filter(),
      granularity: next,
    });
  }

  protected onIncludeTestChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.includeTestPayments.set(checked);
    this.filterChange.emit({
      ...this.filter(),
      includeTest: checked,
    });
  }
}
