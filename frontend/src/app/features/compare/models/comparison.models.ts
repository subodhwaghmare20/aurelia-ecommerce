import type { ApiProduct } from '../../../core/models/catalog.model';

export const MAX_COMPARE_PRODUCTS = 4;

export interface ComparisonSpecRow {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  readonly valuesByProductId: Readonly<Record<string, string | null>>;
  readonly hasDifference: boolean;
}

export interface ComparisonResponseData {
  readonly products: readonly ApiProduct[];
  readonly maxProducts: number;
  readonly category: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly specificationRows: readonly ComparisonSpecRow[];
}
