export interface CategorySubLink {
  readonly label: string;
  readonly route: string;
}

export interface CategoryNavItem {
  readonly id: string;
  readonly label: string;
  readonly route: string;
  readonly children?: readonly CategorySubLink[];
}

export interface FooterLink {
  readonly label: string;
  readonly route: string;
  readonly queryParams?: Readonly<Record<string, string>>;
  readonly fragment?: string;
}

export interface FooterColumn {
  readonly heading: string;
  readonly links: readonly FooterLink[];
}

export interface SearchSuggestion {
  readonly id: string;
  readonly label: string;
  readonly category: string;
}
