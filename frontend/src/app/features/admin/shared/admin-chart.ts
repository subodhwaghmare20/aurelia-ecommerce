import { CommonModule, CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AdminEmptyStateComponent } from './admin-empty-state';

export interface AdminChartDatum {
  readonly label: string;
  readonly value: number;
  readonly secondaryValue?: number;
  readonly hint?: string;
}

const CHART_PALETTE = [
  '#b45309',
  '#0f172a',
  '#0369a1',
  '#15803d',
  '#7c3aed',
  '#be123c',
  '#0d9488',
  '#64748b',
];

@Component({
  selector: 'app-admin-chart',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, AdminEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-panel" [attr.aria-label]="title()">
      <header class="admin-panel__header">
        <div>
          <h3 class="admin-panel__title">{{ title() }}</h3>
          @if (subtitle()) {
            <p class="admin-panel__subtitle">{{ subtitle() }}</p>
          }
        </div>
        @if (valueFormat() === 'currency' && totalSum() > 0) {
          <span class="admin-panel__pill">
            Total: {{ totalSum() | currency: 'INR' : 'symbol' : '1.0-0' }}
          </span>
        }
      </header>

      @if (!hasData()) {
        <app-admin-empty-state [title]="emptyTitle()" [description]="emptyDescription()" />
      } @else if (chartType() === 'line') {
        <div class="admin-chart__svg-wrap">
          <svg
            class="admin-chart__svg"
            viewBox="0 0 640 220"
            role="img"
            [attr.aria-label]="title()"
            preserveAspectRatio="none"
          >
            <title>{{ title() }}</title>
            @for (tick of gridTicks(); track tick.y) {
              <line
                x1="44"
                [attr.y1]="tick.y"
                x2="624"
                [attr.y2]="tick.y"
                class="admin-chart__grid-line"
              />
              <text x="6" [attr.y]="tick.y + 4" class="admin-chart__axis-label">
                {{ formatCompact(tick.value) }}
              </text>
            }

            <path [attr.d]="areaPath()" class="admin-chart__area" />
            <path [attr.d]="linePath()" class="admin-chart__line" />

            @for (pt of plottedPoints(); track pt.index) {
              <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="3.5" class="admin-chart__dot">
                <title>{{ pt.label }}: {{ formatCompact(pt.value) }}</title>
              </circle>
            }
          </svg>
          <div class="admin-chart__x-labels">
            @for (lbl of xAxisLabels(); track $index) {
              <span>{{ lbl }}</span>
            }
          </div>
        </div>
      } @else if (chartType() === 'bar') {
        <div class="admin-chart__svg-wrap">
          <svg
            class="admin-chart__svg"
            viewBox="0 0 640 220"
            role="img"
            [attr.aria-label]="title()"
            preserveAspectRatio="none"
          >
            <title>{{ title() }}</title>
            @for (tick of gridTicks(); track tick.y) {
              <line
                x1="44"
                [attr.y1]="tick.y"
                x2="624"
                [attr.y2]="tick.y"
                class="admin-chart__grid-line"
              />
              <text x="6" [attr.y]="tick.y + 4" class="admin-chart__axis-label">
                {{ formatCompact(tick.value) }}
              </text>
            }

            @for (bar of verticalBars(); track bar.index) {
              <rect
                [attr.x]="bar.x"
                [attr.y]="bar.y"
                [attr.width]="bar.width"
                [attr.height]="bar.height"
                rx="3"
                class="admin-chart__bar"
              >
                <title>{{ bar.label }}: {{ formatCompact(bar.value) }}</title>
              </rect>
            }
          </svg>
          <div class="admin-chart__x-labels">
            @for (lbl of xAxisLabels(); track $index) {
              <span>{{ lbl }}</span>
            }
          </div>
        </div>
      } @else if (chartType() === 'horizontal-bar') {
        <ul class="admin-hbar-list">
          @for (item of horizontalBars(); track item.label) {
            <li class="admin-hbar-list__item">
              <div class="admin-hbar-list__meta">
                <span class="admin-hbar-list__label">{{ item.label }}</span>
                <span class="admin-hbar-list__val">
                  @if (valueFormat() === 'currency') {
                    {{ item.value | currency: 'INR' : 'symbol' : '1.0-0' }}
                  } @else {
                    {{ item.value | number: '1.0-0' }}
                  }
                  @if (item.hint) {
                    <small>({{ item.hint }})</small>
                  }
                </span>
              </div>
              <div class="admin-hbar-list__track">
                <div
                  class="admin-hbar-list__fill"
                  [style.width.%]="item.widthPct"
                  [style.background]="item.color"
                ></div>
              </div>
            </li>
          }
        </ul>
      } @else {
        <div class="admin-donut-layout">
          <svg class="admin-donut-svg" viewBox="0 0 180 180" role="img" [attr.aria-label]="title()">
            <title>{{ title() }}</title>
            <circle cx="90" cy="90" r="64" fill="none" stroke="#e2e8f0" stroke-width="24" />
            @for (seg of donutSegments(); track seg.label) {
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                [attr.stroke]="seg.color"
                stroke-width="24"
                [attr.stroke-dasharray]="seg.dashArray"
                [attr.stroke-dashoffset]="seg.dashOffset"
                transform="rotate(-90 90 90)"
              >
                <title>{{ seg.label }}: {{ seg.value }} ({{ seg.pct }}%)</title>
              </circle>
            }
            <text x="90" y="86" text-anchor="middle" class="admin-donut-total">
              {{ formatCompact(totalSum()) }}
            </text>
            <text x="90" y="104" text-anchor="middle" class="admin-donut-sub">Total</text>
          </svg>

          <ul class="admin-donut-legend">
            @for (seg of donutSegments(); track seg.label) {
              <li>
                <span class="admin-donut-legend__swatch" [style.background]="seg.color"></span>
                <span class="admin-donut-legend__name">{{ seg.label }}</span>
                <span class="admin-donut-legend__val">{{ seg.value }} ({{ seg.pct }}%)</span>
              </li>
            }
          </ul>
        </div>
      }
    </section>
  `,
})
export class AdminChartComponent {
  public readonly title = input.required<string>();
  public readonly subtitle = input<string>('');
  public readonly data = input<readonly AdminChartDatum[]>([]);
  public readonly chartType = input<'line' | 'bar' | 'horizontal-bar' | 'donut'>('line');
  public readonly valueFormat = input<'number' | 'currency'>('number');
  public readonly emptyTitle = input<string>('No records for this window');
  public readonly emptyDescription = input<string>(
    'Data will appear automatically once matching orders or transactions occur.',
  );

  protected readonly hasData = computed(() => {
    const items = this.data();
    return items.length > 0 && items.some((d) => d.value > 0);
  });

  protected readonly totalSum = computed(() =>
    this.data().reduce((sum, item) => sum + (item.value || 0), 0),
  );

  private readonly maxVal = computed(() => {
    const m = Math.max(...this.data().map((d) => d.value || 0), 0);
    return m > 0 ? m : 1;
  });

  protected readonly gridTicks = computed(() => {
    const max = this.maxVal();
    return [0, 0.5, 1].map((ratio) => ({
      y: Math.round(188 - ratio * 158),
      value: Math.round(max * ratio),
    }));
  });

  protected readonly plottedPoints = computed(() => {
    const items = this.data();
    if (items.length === 0) {
      return [];
    }
    const max = this.maxVal();
    const xStart = 52;
    const width = 564;
    const step = items.length > 1 ? width / (items.length - 1) : 0;

    return items.map((d, index) => {
      const x = items.length === 1 ? xStart + width / 2 : xStart + index * step;
      const y = 188 - (d.value / max) * 158;
      return { index, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ...d };
    });
  });

  protected readonly linePath = computed(() => {
    const pts = this.plottedPoints();
    if (pts.length === 0) {
      return '';
    }
    return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  });

  protected readonly areaPath = computed(() => {
    const pts = this.plottedPoints();
    if (pts.length === 0) {
      return '';
    }
    const first = pts[0];
    const last = pts[pts.length - 1];
    return `${this.linePath()} L ${last.x} 188 L ${first.x} 188 Z`;
  });

  protected readonly verticalBars = computed(() => {
    const items = this.data();
    if (items.length === 0) {
      return [];
    }
    const max = this.maxVal();
    const plotWidth = 568;
    const slotWidth = plotWidth / items.length;
    const barWidth = Math.max(4, Math.min(34, slotWidth * 0.64));

    return items.map((d, index) => {
      const height = Math.max(d.value > 0 ? 3 : 0, (d.value / max) * 158);
      const x = 50 + index * slotWidth + (slotWidth - barWidth) / 2;
      const y = 188 - height;
      return {
        index,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        width: Number(barWidth.toFixed(1)),
        height: Number(height.toFixed(1)),
        ...d,
      };
    });
  });

  protected readonly xAxisLabels = computed(() => {
    const items = this.data();
    if (items.length <= 6) {
      return items.map((d) => d.label);
    }
    const step = Math.ceil(items.length / 6);
    const picked: string[] = [];
    for (let i = 0; i < items.length; i += step) {
      picked.push(items[i].label);
    }
    const lastLabel = items[items.length - 1]?.label;
    if (lastLabel && picked[picked.length - 1] !== lastLabel) {
      picked[picked.length - 1] = lastLabel;
    }
    return picked;
  });

  protected readonly horizontalBars = computed(() => {
    const max = this.maxVal();
    return this.data().map((d, idx) => ({
      ...d,
      widthPct: Math.max(d.value > 0 ? 4 : 0, Math.round((d.value / max) * 100)),
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  });

  protected readonly donutSegments = computed(() => {
    const total = this.totalSum();
    if (total <= 0) {
      return [];
    }
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return this.data()
      .filter((d) => d.value > 0)
      .map((d, idx) => {
        const fraction = d.value / total;
        const length = fraction * circumference;
        const dashOffset = -cumulative;
        cumulative += length;
        return {
          label: d.label,
          value: d.value,
          pct: Math.round(fraction * 1000) / 10,
          dashArray: `${length.toFixed(2)} ${circumference.toFixed(2)}`,
          dashOffset: dashOffset.toFixed(2),
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
        };
      });
  });

  protected formatCompact(val: number): string {
    const prefix = this.valueFormat() === 'currency' ? '₹' : '';
    if (val >= 1_000_000) {
      return `${prefix}${(val / 1_000_000).toFixed(1)}M`;
    }
    if (val >= 1_000) {
      return `${prefix}${(val / 1_000).toFixed(1)}k`;
    }
    return `${prefix}${val}`;
  }
}
