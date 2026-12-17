import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { AutocompleteOption } from '../../models/search.model';

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

interface TextSegment {
  readonly text: string;
  readonly match: boolean;
}

@Component({
  selector: 'app-search-autocomplete',
  standalone: true,
  imports: [NgOptimizedImage],
  templateUrl: './search-autocomplete.html',
  styleUrl: './search-autocomplete.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchAutocomplete {
  public readonly query = input<string>('');
  public readonly options = input<readonly AutocompleteOption[]>([]);
  public readonly activeIndex = input<number>(-1);
  public readonly isLoading = input<boolean>(false);
  public readonly hasRecentSearches = input<boolean>(false);

  public readonly optionSelected = output<AutocompleteOption>();
  public readonly clearRecentClicked = output<void>();

  protected formatPrice(price: number): string {
    return INR_FORMATTER.format(price);
  }

  protected highlightSegments(text: string): readonly TextSegment[] {
    const q = this.query().trim();
    if (!q) {
      return [{ text, match: false }];
    }

    const escaped = q
      .split(/\s+/)
      .filter((t) => t.length > 0)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    if (escaped.length === 0) {
      return [{ text, match: false }];
    }

    const regex = new RegExp(`(${escaped.join('|')})`, 'ig');
    const parts = text.split(regex);
    const lowerTokens = new Set(q.toLowerCase().split(/\s+/));

    return parts
      .filter((part) => part.length > 0)
      .map((part) => ({
        text: part,
        match:
          lowerTokens.has(part.toLowerCase()) ||
          escaped.some((t) => new RegExp(`^${t}$`, 'i').test(part)),
      }));
  }
}
