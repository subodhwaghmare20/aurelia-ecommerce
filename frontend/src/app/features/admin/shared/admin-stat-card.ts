import { CommonModule, CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ComparisonMetric } from '../models/admin-analytics.models';

@Component({
  selector: 'app-admin-stat-card',
  standalone: true,
  imports: [CommonModule, CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="admin-stat-card" [class]="'admin-stat-card admin-stat-card--' + tone()">
      <header class="admin-stat-card__header">
        <span class="admin-stat-card__title">{{ label() }}</span>
        @if (badge()) {
          <span class="admin-stat-card__badge">{{ badge() }}</span>
        }
      </header>

      <div class="admin-stat-card__value">
        @if (format() === 'currency') {
          {{ displayValue() | currency: 'INR' : 'symbol' : '1.0-2' }}
        } @else if (format() === 'percent') {
          {{ displayValue() | number: '1.0-2' }}%
        } @else {
          {{ displayValue() | number: '1.0-0' }}
        }
      </div>

      @if (metric(); as m) {
        <footer class="admin-stat-card__footer">
          <span
            class="admin-stat-card__delta"
            [class.is-up]="deltaTrend() === 'up'"
            [class.is-down]="deltaTrend() === 'down'"
            [class.is-flat]="deltaTrend() === 'flat'"
          >
            @if (m.trend === 'up') {
              ▲
            } @else if (m.trend === 'down') {
              ▼
            } @else {
              ●
            }
            @if (m.percentageChange !== null) {
              {{ m.percentageChange > 0 ? '+' : '' }}{{ m.percentageChange | number: '1.0-1' }}%
            } @else {
              New vs 0
            }
          </span>
          <span class="admin-stat-card__hint">{{ comparisonHint() }}</span>
        </footer>
      } @else if (subtitle()) {
        <footer class="admin-stat-card__footer">
          <span class="admin-stat-card__hint">{{ subtitle() }}</span>
        </footer>
      }
    </article>
  `,
})
export class AdminStatCardComponent {
  public readonly label = input.required<string>();
  public readonly value = input<number | null>(null);
  public readonly metric = input<ComparisonMetric | null>(null);
  public readonly format = input<'number' | 'currency' | 'percent'>('number');
  public readonly subtitle = input<string>('');
  public readonly badge = input<string>('');
  public readonly comparisonHint = input<string>('vs previous period');
  public readonly invertTrend = input<boolean>(false);
  public readonly tone = input<'default' | 'accent' | 'warning' | 'danger' | 'success'>('default');

  protected readonly displayValue = computed(() => {
    const m = this.metric();
    if (m) {
      return m.current;
    }
    return this.value() ?? 0;
  });

  protected readonly deltaTrend = computed<'up' | 'down' | 'flat'>(() => {
    const m = this.metric();
    if (!m || m.trend === 'flat') {
      return 'flat';
    }
    if (!this.invertTrend()) {
      return m.trend;
    }
    return m.trend === 'up' ? 'down' : 'up';
  });
}
