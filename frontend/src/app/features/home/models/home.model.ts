export interface HeroSlide {
  readonly id: string;
  readonly promoLabel: string;
  readonly headline: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly ctaRoute: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly theme: 'slate' | 'warm' | 'sage';
}

export interface CategoryCardItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly image: string;
  readonly ctaLabel: string;
}

export interface PromotionalBannerItem {
  readonly id: string;
  readonly eyebrow: string;
  readonly heading: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly targetRoute: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly tone: 'dark' | 'sand' | 'light';
}

export interface BrandItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly tagline: string;
}

export type BenefitIconName = 'shipping' | 'shield' | 'returns' | 'support' | 'verified' | 'offers';

export interface ServiceBenefitItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: BenefitIconName;
}
