import type { PromotionalBannerItem, ServiceBenefitItem } from '../models/home.model';

export const PROMOTIONAL_BANNERS: readonly PromotionalBannerItem[] = [
  {
    id: 'promo-electronics',
    eyebrow: 'Electronics Offers',
    heading: 'Up to 40% Off Smartphones & Audio',
    description: 'No-cost EMI options and instant bank discounts on flagship devices.',
    ctaLabel: 'Shop Tech Offers',
    targetRoute: '/products/category/electronics',
    image: '/images/banners/promo-electronics.jpg',
    imageAlt: 'Tablet, smartphone, and wireless earbuds arranged on a matte slate surface',
    tone: 'dark',
  },
  {
    id: 'promo-fashion',
    eyebrow: 'Fashion Collection',
    heading: 'Minimalist Knitwear & Tailored Layers',
    description: 'Curated seasonal essentials starting at ₹1,299 with easy 14-day exchanges.',
    ctaLabel: 'Explore Fashion',
    targetRoute: '/products/category/fashion',
    image: '/images/banners/promo-fashion.jpg',
    imageAlt: 'Boutique wardrobe rack with neutral knitwear and accessories',
    tone: 'sand',
  },
  {
    id: 'promo-kitchen',
    eyebrow: 'Home & Kitchen',
    heading: 'Cookware & Countertop Upgrades',
    description: 'Bundle savings on matte cookware, coffee gear, and smart kitchen appliances.',
    ctaLabel: 'Shop Kitchen Deals',
    targetRoute: '/products/category/home-kitchen',
    image: '/images/banners/promo-kitchen.jpg',
    imageAlt: 'Matte black cookware, ceramic mugs, and wooden utensils on a bright counter',
    tone: 'light',
  },
];

export const SERVICE_BENEFITS: readonly ServiceBenefitItem[] = [
  {
    id: 'ben-shipping',
    title: 'Free Shipping',
    description: 'Complimentary pan-India delivery on all orders above ₹999.',
    icon: 'shipping',
  },
  {
    id: 'ben-payments',
    title: 'Secure Payments',
    description: '256-bit encrypted checkout supporting UPI, cards, and netbanking.',
    icon: 'shield',
  },
  {
    id: 'ben-returns',
    title: 'Easy Returns',
    description: 'Hassle-free 14-day return and pickup window on eligible items.',
    icon: 'returns',
  },
  {
    id: 'ben-support',
    title: '24/7 Customer Support',
    description: 'Round-the-clock order assistance from dedicated support specialists.',
    icon: 'support',
  },
  {
    id: 'ben-genuine',
    title: 'Genuine Products',
    description: '100% authentic merchandise sourced directly from authorized brands.',
    icon: 'verified',
  },
  {
    id: 'ben-offers',
    title: 'Exclusive Offers',
    description: 'Member-first flash deals, seasonal bundles, and bank cashback.',
    icon: 'offers',
  },
];
