import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SectionHeading } from '../../../../shared/components/section-heading/section-heading';
import type { PublicPromotionOfferDto } from '../../../promotions/models/promotion.models';
import { PROMOTIONAL_BANNERS } from '../../data/home-data';

type PromoBannerItem = (typeof PROMOTIONAL_BANNERS)[number];

@Component({
  selector: 'app-promotional-banners',
  standalone: true,
  imports: [NgOptimizedImage, RouterLink, SectionHeading],
  templateUrl: './promotional-banners.html',
  styleUrl: './promotional-banners.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PromotionalBanners {
  public readonly liveCampaigns = input<readonly PublicPromotionOfferDto[]>([]);

  protected readonly banners = computed<readonly PromoBannerItem[]>(() => {
    const live = this.liveCampaigns();
    if (live.length > 0) {
      const tones: PromoBannerItem['tone'][] = ['light', 'dark', 'sand'];
      const dynamicBanners: PromoBannerItem[] = live.slice(0, 3).map((camp, idx) => ({
        id: camp.id,
        eyebrow: camp.badgeText || camp.discountLabel,
        heading: camp.name,
        description: camp.description || camp.discountLabel,
        ctaLabel: camp.ctaLabel || 'Explore Offer',
        targetRoute: camp.ctaUrl || '/products',
        image: camp.bannerUrl || PROMOTIONAL_BANNERS[idx % PROMOTIONAL_BANNERS.length]!.image,
        imageAlt: camp.bannerAlt || camp.name,
        tone: tones[idx % tones.length]!,
      }));
      return dynamicBanners;
    }
    return PROMOTIONAL_BANNERS;
  });
}
