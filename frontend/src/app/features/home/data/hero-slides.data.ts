import type { HeroSlide } from '../models/home.model';

export const HERO_SLIDES: readonly HeroSlide[] = [
  {
    id: 'slide-electronics',
    promoLabel: 'Weekend Tech Event · Up to 40% Off',
    headline: 'Precision Audio & Flagship Computing',
    description:
      'Upgrade your workspace and commute with studio-grade noise-cancelling headphones, ultrabooks, and smart wearables.',
    ctaLabel: 'Explore Electronics Deals',
    ctaRoute: '/products/category/electronics',
    image: '/images/banners/hero-electronics.jpg',
    imageAlt: 'Minimalist wireless headphones, slim laptop, and smartwatch on a studio pedestal',
    theme: 'slate',
  },
  {
    id: 'slide-fashion',
    promoLabel: 'New Season Edit · Starting ₹1,299',
    headline: 'Effortless Wardrobe Staples for Everyday Wear',
    description:
      'Breathable linen outerwear, structured leather totes, and lightweight sneakers crafted for comfort and durability.',
    ctaLabel: 'Shop Fashion Collection',
    ctaRoute: '/products/category/fashion',
    image: '/images/banners/hero-fashion.jpg',
    imageAlt: 'Tailored linen outerwear, leather tote bag, and minimalist sneakers flat-lay',
    theme: 'warm',
  },
  {
    id: 'slide-home',
    promoLabel: 'Home & Kitchen Upgrade · Free Delivery',
    headline: 'Modern Appliances & Artisanal Tableware',
    description:
      'Bring café-quality espresso makers, precision air fryers, and warm Scandinavian accents into your kitchen.',
    ctaLabel: 'Discover Home & Kitchen',
    ctaRoute: '/products/category/home-kitchen',
    image: '/images/banners/hero-home.jpg',
    imageAlt: 'Brushed stainless espresso maker and ceramic bowls on a marble kitchen counter',
    theme: 'sage',
  },
];
