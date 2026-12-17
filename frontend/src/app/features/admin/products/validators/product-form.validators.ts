import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const PRODUCT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PRODUCT_SKU_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;

export function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function sellingPriceNotExceedMrpValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const mrp = Number(group.get('originalPrice')?.value);
    const selling = Number(group.get('sellingPrice')?.value);
    if (Number.isFinite(mrp) && Number.isFinite(selling) && mrp > 0 && selling > mrp) {
      return { sellingExceedsMrp: true };
    }
    return null;
  };
}

export function uniqueVariantSkusValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const arr = control as unknown as { controls?: AbstractControl[] };
    const controls = arr.controls ?? [];
    const seen = new Set<string>();
    for (const row of controls) {
      const sku = String(row.get('variantSku')?.value ?? '')
        .trim()
        .toUpperCase();
      if (!sku) continue;
      if (seen.has(sku)) {
        return { duplicateVariantSku: sku };
      }
      seen.add(sku);
    }
    return null;
  };
}
