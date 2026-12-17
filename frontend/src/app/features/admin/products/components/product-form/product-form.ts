import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiBrand, ApiCategory } from '../../../../../core/models/catalog.model';
import { BrandService } from '../../../../../core/services/brand.service';
import { CategoryService } from '../../../../../core/services/category.service';
import type {
  AdminProductDetail,
  AdminProductWritePayload,
  QueuedLocalImage,
} from '../../models/admin-product.model';
import {
  PRODUCT_SKU_PATTERN,
  PRODUCT_SLUG_PATTERN,
  sellingPriceNotExceedMrpValidator,
  slugifyName,
  uniqueVariantSkusValidator,
} from '../../validators/product-form.validators';
import { ProductBasicInfoComponent } from '../product-basic-info/product-basic-info';
import { ProductImageManagerComponent } from '../product-image-manager/product-image-manager';
import { ProductPricingComponent } from '../product-pricing/product-pricing';
import { ProductSeoComponent } from '../product-seo/product-seo';
import { ProductShippingComponent } from '../product-shipping/product-shipping';
import { ProductSpecificationsComponent } from '../product-specifications/product-specifications';
import { ProductStatusComponent } from '../product-status/product-status';
import { ProductVariantsComponent } from '../product-variants/product-variants';

@Component({
  selector: 'app-product-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ProductBasicInfoComponent,
    ProductPricingComponent,
    ProductImageManagerComponent,
    ProductSpecificationsComponent,
    ProductVariantsComponent,
    ProductShippingComponent,
    ProductSeoComponent,
    ProductStatusComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="admin-product-form" [formGroup]="productForm" (ngSubmit)="onSaveDraft()">
      <div class="admin-form-sticky-bar">
        <div class="admin-form-sticky-bar__status">
          @if (isDirty()) {
            <span class="admin-unsaved-badge">Unsaved changes</span>
          } @else {
            <span class="admin-cell-sub">All changes saved</span>
          }
        </div>

        <div class="admin-form-sticky-bar__actions">
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            [disabled]="saving()"
            (click)="onSaveDraft()"
          >
            {{ saving() ? 'Saving…' : 'Save Draft' }}
          </button>
          <button
            type="button"
            class="admin-btn admin-btn--primary"
            [disabled]="saving()"
            (click)="onPublish()"
          >
            {{ saving() ? 'Publishing…' : 'Save & Publish' }}
          </button>
        </div>
      </div>

      @if (submitError(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      <app-product-basic-info
        [form]="productForm"
        [categories]="categories()"
        [brands]="brands()"
        [selectedCategoryId]="selectedCategoryId()"
        (nameChanged)="onNameInput()"
        (slugManuallyEdited)="slugTouched = true"
      />

      <app-product-pricing [pricingGroup]="pricingGroup" />

      <app-product-image-manager
        [productId]="existingProduct()?.id ?? null"
        [productName]="productForm.get('name')?.value ?? 'Product'"
        [mainImage]="existingProduct()?.mainImage ?? null"
        [galleryImages]="existingProduct()?.galleryImages ?? []"
        (imagesUpdated)="reloadRequested.emit()"
        (queuedChanged)="queuedImagesChanged.emit($event)"
      />

      <app-product-specifications
        [specsArray]="specificationsArray"
        (addRow)="addSpecRow()"
        (removeRow)="removeSpecRow($event)"
        (moveRow)="moveSpecRow($event)"
      />

      <app-product-variants
        [variantsArray]="variantsArray"
        (addVariant)="addVariantRow()"
        (removeVariant)="removeVariantRow($event)"
      />

      <app-product-shipping [form]="productForm" />

      <app-product-seo [form]="productForm" (autoFill)="autoFillSeo()" />

      <app-product-status [form]="productForm" />
    </form>
  `,
})
export class ProductFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly categoryService = inject(CategoryService);
  private readonly brandService = inject(BrandService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly existingProduct = input<AdminProductDetail | null>(null);
  public readonly saving = input<boolean>(false);
  public readonly submitError = input<string | null>(null);

  public readonly formSubmit = output<AdminProductWritePayload>();
  public readonly queuedImagesChanged = output<readonly QueuedLocalImage[]>();
  public readonly reloadRequested = output<void>();
  public readonly dirtyChange = output<boolean>();

  protected readonly categories = signal<readonly ApiCategory[]>([]);
  protected readonly brands = signal<readonly ApiBrand[]>([]);
  protected slugTouched = false;

  protected readonly pricingGroup = this.fb.group(
    {
      originalPrice: [999, [Validators.required, Validators.min(1)]],
      sellingPrice: [799, [Validators.required, Validators.min(1)]],
      discountType: ['none' as 'none' | 'percentage' | 'fixed'],
      discountValue: [0, [Validators.min(0)]],
      taxPercentage: [18, [Validators.min(0), Validators.max(50)]],
      taxInclusive: [true],
      currency: ['INR'],
      costPrice: [null as number | null],
      minimumSellingPrice: [null as number | null],
    },
    { validators: sellingPriceNotExceedMrpValidator() },
  );

  protected readonly specificationsArray = this.fb.array<FormGroup>([]);
  protected readonly variantsArray = this.fb.array<FormGroup>([], {
    validators: uniqueVariantSkusValidator(),
  });

  protected readonly productForm: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    slug: ['', [Validators.required, Validators.pattern(PRODUCT_SLUG_PATTERN)]],
    sku: ['', [Validators.required, Validators.pattern(PRODUCT_SKU_PATTERN)]],
    productType: ['physical'],
    categoryId: ['', [Validators.required]],
    subcategoryId: [''],
    brandId: ['', [Validators.required]],
    modelNumber: [''],
    barcode: [''],
    countryOfOrigin: ['India'],
    manufacturerName: [''],
    manufacturerContactDetails: [''],
    shortDescription: [
      '',
      [Validators.required, Validators.minLength(10), Validators.maxLength(400)],
    ],
    fullDescription: [
      '',
      [Validators.required, Validators.minLength(20), Validators.maxLength(5000)],
    ],
    pricing: this.pricingGroup,
    specifications: this.specificationsArray,
    variants: this.variantsArray,
    lengthCm: [null as number | null],
    widthCm: [null as number | null],
    heightCm: [null as number | null],
    weightGrams: [null as number | null],
    shippingClass: ['standard'],
    estimatedDispatchDays: [2],
    requiresShipping: [true],
    isFragile: [false],
    freeShippingEligible: [true],
    warrantyDuration: ['1 Year'],
    warrantyDetails: ['1 Year Manufacturer Warranty'],
    returnEligible: [true],
    returnWindowDays: [14],
    replacementEligible: [true],
    replacementWindowDays: [7],
    returnPolicyDescription: [''],
    seoTitle: [''],
    seoDescription: [''],
    seoCanonicalUrl: [''],
    seoOgImage: [''],
    tagsText: [''],
    keywordsText: [''],
    status: ['draft'],
    publicationStatus: ['unpublished'],
    stockCount: [0],
    availability: ['out_of_stock'],
    condition: ['new'],
    displayPriority: [0],
    badge: [''],
    isFeatured: [false],
    isNewArrival: [false],
    isTrending: [false],
    isRecommended: [false],
    showOnHomepage: [true],
  });

  protected readonly selectedCategoryId = signal<string>('');
  protected readonly isDirty = computed(() => this.productForm.dirty);

  public ngOnInit(): void {
    this.categoryService
      .getCategoryTree()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (cats) => this.categories.set(cats) });
    this.brandService
      .getBrands()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (brs) => this.brands.set(brs) });

    this.productForm
      .get('categoryId')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((val) => {
        this.selectedCategoryId.set(String(val ?? ''));
      });

    this.productForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.dirtyChange.emit(this.productForm.dirty);
    });

    const existing = this.existingProduct();
    if (existing) {
      this.patchFromExisting(existing);
    }
  }

  public hasUnsavedChanges(): boolean {
    return this.productForm.dirty;
  }

  public markPristine(): void {
    this.productForm.markAsPristine();
    this.dirtyChange.emit(false);
  }

  private patchFromExisting(p: AdminProductDetail): void {
    this.slugTouched = true;
    this.selectedCategoryId.set(p.category.id);

    this.productForm.patchValue({
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      productType: p.productType,
      categoryId: p.category.id,
      subcategoryId: p.subcategory?.id ?? '',
      brandId: p.brand.id,
      modelNumber: p.modelNumber,
      barcode: p.barcode,
      countryOfOrigin: p.countryOfOrigin,
      manufacturerName: p.manufacturer.name,
      manufacturerContactDetails: p.manufacturer.contactDetails,
      shortDescription: p.shortDescription,
      fullDescription: p.fullDescription,
      lengthCm: p.dimensions.lengthCm ?? null,
      widthCm: p.dimensions.widthCm ?? null,
      heightCm: p.dimensions.heightCm ?? null,
      weightGrams: p.dimensions.weightGrams ?? null,
      shippingClass: p.shippingInfo.shippingClass,
      estimatedDispatchDays: p.shippingInfo.estimatedDispatchDays,
      requiresShipping: p.shippingInfo.requiresShipping,
      isFragile: p.shippingInfo.isFragile,
      freeShippingEligible: p.shippingInfo.freeShippingEligible,
      warrantyDuration: p.warrantyDuration,
      warrantyDetails: p.warrantyDetails,
      returnEligible: p.returnPolicy.returnEligible,
      returnWindowDays: p.returnPolicy.returnWindowDays,
      replacementEligible: p.returnPolicy.replacementEligible,
      replacementWindowDays: p.returnPolicy.replacementWindowDays,
      returnPolicyDescription: p.returnPolicyDescription,
      seoTitle: p.seo.title,
      seoDescription: p.seo.description,
      seoCanonicalUrl: p.seo.canonicalUrl ?? '',
      seoOgImage: p.seo.ogImage ?? '',
      tagsText: p.tags.join(', '),
      keywordsText: p.searchKeywords.join(', '),
      status: p.status,
      publicationStatus: p.publicationStatus,
      stockCount: p.stockCount,
      availability: p.availability,
      condition: p.condition,
      displayPriority: p.displayPriority,
      badge: p.badge ?? '',
      isFeatured: p.isFeatured,
      isNewArrival: p.isNewArrival,
      isTrending: p.isTrending,
      isRecommended: p.isRecommended,
      showOnHomepage: p.showOnHomepage,
    });

    this.pricingGroup.patchValue({
      originalPrice: p.pricing.originalPrice,
      sellingPrice: p.pricing.sellingPrice,
      discountType: p.pricing.discountType,
      discountValue: p.pricing.discountValue,
      taxPercentage: p.pricing.taxPercentage,
      taxInclusive: p.pricing.taxInclusive,
      currency: p.pricing.currency,
      costPrice: p.pricing.costPrice ?? null,
      minimumSellingPrice: p.pricing.minimumSellingPrice ?? null,
    });

    this.specificationsArray.clear();
    for (const spec of p.specifications) {
      this.specificationsArray.push(
        this.fb.group({
          group: [spec.group ?? 'General'],
          key: [spec.key],
          label: [spec.label, Validators.required],
          value: [spec.value, Validators.required],
        }),
      );
    }

    this.variantsArray.clear();
    for (const v of p.variants) {
      const attrsText = Object.entries(v.attributes)
        .map(([k, val]) => `${k}:${val}`)
        .join(', ');
      this.variantsArray.push(
        this.fb.group({
          variantName: [v.variantName ?? ''],
          variantSku: [v.variantSku, Validators.required],
          attributesText: [attrsText, Validators.required],
          priceOverride: [v.priceOverride],
          mrpOverride: [v.mrpOverride ?? null],
          stockQuantity: [v.stockQuantity],
          availability: [v.availability ?? 'in_stock'],
          isActive: [v.isActive],
        }),
      );
    }

    this.markPristine();
  }

  protected onNameInput(): void {
    if (!this.slugTouched) {
      const nameVal = String(this.productForm.get('name')?.value ?? '');
      this.productForm.get('slug')?.setValue(slugifyName(nameVal), { emitEvent: false });
    }
  }

  protected addSpecRow(): void {
    this.specificationsArray.push(
      this.fb.group({
        group: ['General'],
        key: [''],
        label: ['', Validators.required],
        value: ['', Validators.required],
      }),
    );
    this.productForm.markAsDirty();
  }

  protected removeSpecRow(index: number): void {
    this.specificationsArray.removeAt(index);
    this.productForm.markAsDirty();
  }

  protected moveSpecRow(ev: { index: number; direction: -1 | 1 }): void {
    const target = ev.index + ev.direction;
    if (target < 0 || target >= this.specificationsArray.length) return;
    const ctrl = this.specificationsArray.at(ev.index);
    this.specificationsArray.removeAt(ev.index);
    this.specificationsArray.insert(target, ctrl);
    this.productForm.markAsDirty();
  }

  protected addVariantRow(): void {
    this.variantsArray.push(
      this.fb.group({
        variantName: [''],
        variantSku: ['', Validators.required],
        attributesText: ['color:Black', Validators.required],
        priceOverride: [null as number | null],
        mrpOverride: [null as number | null],
        stockQuantity: [0],
        availability: ['in_stock'],
        isActive: [true],
      }),
    );
    this.productForm.markAsDirty();
  }

  protected removeVariantRow(index: number): void {
    this.variantsArray.removeAt(index);
    this.productForm.markAsDirty();
  }

  protected autoFillSeo(): void {
    const name = String(this.productForm.get('name')?.value ?? '').trim();
    const slug = String(this.productForm.get('slug')?.value ?? '').trim();
    const shortDesc = String(this.productForm.get('shortDescription')?.value ?? '').trim();
    this.productForm.patchValue({
      seoTitle: name ? `${name} | Buy Online` : '',
      seoDescription: shortDesc,
      seoCanonicalUrl: slug ? `/products/${slug}` : '',
    });
    this.productForm.markAsDirty();
  }

  protected onSaveDraft(): void {
    this.submitWithMode('draft');
  }

  protected onPublish(): void {
    this.submitWithMode('publish');
  }

  private parseCommaList(raw: unknown): string[] {
    return String(raw ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  private parseAttributesPairs(raw: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const pair of raw.split(',')) {
      const idx = pair.indexOf(':');
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (k && v) {
          out[k] = v;
        }
      }
    }
    return out;
  }

  private submitWithMode(mode: 'draft' | 'publish'): void {
    this.productForm.markAllAsTouched();
    if (this.productForm.invalid) {
      return;
    }

    const v = this.productForm.getRawValue();
    const status =
      mode === 'publish'
        ? Number(v.stockCount) === 0
          ? 'out_of_stock'
          : 'active'
        : v.status === 'archived'
          ? 'archived'
          : 'draft';
    const publicationStatus = mode === 'publish' ? 'published' : 'unpublished';

    const payload: AdminProductWritePayload = {
      name: String(v.name).trim(),
      slug: String(v.slug).trim().toLowerCase(),
      sku: String(v.sku).trim().toUpperCase(),
      shortDescription: String(v.shortDescription).trim(),
      fullDescription: String(v.fullDescription).trim(),
      productType: v.productType,
      categoryId: String(v.categoryId),
      subcategoryId: v.subcategoryId ? String(v.subcategoryId) : null,
      brandId: String(v.brandId),
      modelNumber: String(v.modelNumber ?? '').trim(),
      barcode: String(v.barcode ?? '').trim(),
      countryOfOrigin: String(v.countryOfOrigin ?? 'India').trim(),
      manufacturer: {
        name: String(v.manufacturerName ?? '').trim(),
        contactDetails: String(v.manufacturerContactDetails ?? '').trim(),
      },
      packageContents: [],
      tags: this.parseCommaList(v.tagsText),
      searchKeywords: this.parseCommaList(v.keywordsText),
      pricing: {
        originalPrice: Number(v.pricing.originalPrice),
        sellingPrice: Number(v.pricing.sellingPrice),
        discountType: v.pricing.discountType,
        discountValue: Number(v.pricing.discountValue ?? 0),
        taxPercentage: Number(v.pricing.taxPercentage ?? 18),
        taxInclusive: Boolean(v.pricing.taxInclusive),
        currency: String(v.pricing.currency ?? 'INR'),
        ...(v.pricing.costPrice !== null ? { costPrice: Number(v.pricing.costPrice) } : {}),
        ...(v.pricing.minimumSellingPrice !== null
          ? { minimumSellingPrice: Number(v.pricing.minimumSellingPrice) }
          : {}),
      },
      stockCount: Number(v.stockCount ?? 0),
      availability: v.availability,
      specifications: this.specificationsArray.controls.map((c) => {
        const val = c.getRawValue();
        const label = String(val['label']).trim();
        return {
          key: String(val['key'] || slugifyName(label)),
          label,
          value: String(val['value']).trim(),
          group: String(val['group'] || 'General').trim(),
        };
      }),
      variants: this.variantsArray.controls.map((c) => {
        const val = c.getRawValue();
        return {
          variantName: String(val['variantName'] ?? '').trim(),
          variantSku: String(val['variantSku']).trim().toUpperCase(),
          attributes: this.parseAttributesPairs(String(val['attributesText'] ?? '')),
          priceOverride:
            val['priceOverride'] !== null && val['priceOverride'] !== ''
              ? Number(val['priceOverride'])
              : null,
          mrpOverride:
            val['mrpOverride'] !== null && val['mrpOverride'] !== ''
              ? Number(val['mrpOverride'])
              : null,
          images: [],
          inventoryId: `INV-${String(val['variantSku']).trim().toUpperCase()}`,
          stockQuantity: Number(val['stockQuantity'] ?? 0),
          availability: val['availability'],
          isActive: Boolean(val['isActive']),
        };
      }),
      dimensions: {
        ...(v.lengthCm !== null ? { lengthCm: Number(v.lengthCm) } : {}),
        ...(v.widthCm !== null ? { widthCm: Number(v.widthCm) } : {}),
        ...(v.heightCm !== null ? { heightCm: Number(v.heightCm) } : {}),
        ...(v.weightGrams !== null ? { weightGrams: Number(v.weightGrams) } : {}),
      },
      shippingInfo: {
        freeShippingEligible: Boolean(v.freeShippingEligible),
        estimatedDispatchDays: Number(v.estimatedDispatchDays ?? 2),
        shippingClass: v.shippingClass,
        isFragile: Boolean(v.isFragile),
        requiresShipping: Boolean(v.requiresShipping),
      },
      warrantyDetails: String(v.warrantyDetails ?? '1 Year Manufacturer Warranty').trim(),
      warrantyDuration: String(v.warrantyDuration ?? '1 Year').trim(),
      returnPolicy: {
        returnEligible: Boolean(v.returnEligible),
        returnWindowDays: v.returnEligible ? Number(v.returnWindowDays ?? 14) : 0,
        replacementEligible: Boolean(v.replacementEligible),
        replacementWindowDays: v.replacementEligible ? Number(v.replacementWindowDays ?? 7) : 0,
      },
      returnPolicyDescription: String(v.returnPolicyDescription ?? '').trim(),
      safetyInfo: '',
      condition: v.condition,
      seo: {
        title: String(v.seoTitle ?? '').trim() || `${String(v.name).trim()} | Buy Online`,
        description: String(v.seoDescription ?? '').trim() || String(v.shortDescription).trim(),
        canonicalUrl:
          String(v.seoCanonicalUrl ?? '').trim() || `/products/${String(v.slug).trim()}`,
        ogImage: String(v.seoOgImage ?? '').trim(),
      },
      status,
      publicationStatus,
      isFeatured: Boolean(v.isFeatured),
      isNewArrival: Boolean(v.isNewArrival),
      isTrending: Boolean(v.isTrending),
      isRecommended: Boolean(v.isRecommended),
      showOnHomepage: Boolean(v.showOnHomepage),
      displayPriority: Number(v.displayPriority ?? 0),
      badge: String(v.badge ?? '').trim() || null,
    };

    this.formSubmit.emit(payload);
  }
}
