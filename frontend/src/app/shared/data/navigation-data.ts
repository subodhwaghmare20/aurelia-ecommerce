import type { CategoryNavItem, FooterColumn, SearchSuggestion } from '../models/navigation.model';

export const ANNOUNCEMENT_MESSAGES: readonly string[] = [
  'Free delivery on orders above ₹999 across India.',
  'Special weekend offers — Up to 45% off Electronics & Home Essentials.',
  'Extra ₹250 off for new customers on your first order (Preview Offer).',
  '100% Genuine Products · Secure Payments & 14-Day Easy Returns.',
];

export const CATEGORY_NAV_ITEMS: readonly CategoryNavItem[] = [
  {
    id: 'electronics',
    label: 'Electronics',
    route: '/products/category/electronics',
    children: [
      { label: 'Mobiles', route: '/products/category/mobiles' },
      { label: 'Laptops', route: '/products/category/laptops' },
      { label: 'Headphones', route: '/products/category/headphones' },
      { label: 'Cameras', route: '/products/category/cameras' },
    ],
  },
  {
    id: 'mobiles',
    label: 'Mobiles',
    route: '/products/category/mobiles',
  },
  {
    id: 'fashion',
    label: 'Fashion',
    route: '/products/category/fashion',
    children: [
      { label: 'Men', route: '/products/category/men' },
      { label: 'Women', route: '/products/category/women' },
      { label: 'Footwear', route: '/products/category/footwear' },
    ],
  },
  {
    id: 'men',
    label: 'Men',
    route: '/products/category/men',
  },
  {
    id: 'women',
    label: 'Women',
    route: '/products/category/women',
  },
  {
    id: 'home-kitchen',
    label: 'Home & Kitchen',
    route: '/products/category/home-kitchen',
    children: [
      { label: 'Kitchen Appliances', route: '/products/category/kitchen-appliances' },
      { label: 'Home Decor', route: '/products/category/home-decor' },
    ],
  },
  { id: 'beauty', label: 'Beauty', route: '/products/category/beauty' },
  { id: 'sports', label: 'Sports', route: '/products/category/sports' },
  { id: 'books', label: 'Books', route: '/products/category/books' },
  { id: 'accessories', label: 'Accessories', route: '/products/category/accessories' },
  { id: 'grocery', label: 'Grocery', route: '/products/category/grocery' },
];

export const SEARCH_SUGGESTIONS: readonly SearchSuggestion[] = [
  { id: 's1', label: 'Headphones', category: 'Electronics' },
  { id: 's2', label: '5G Smartphone', category: 'Mobiles' },
  { id: 's3', label: 'Espresso Maker', category: 'Home & Kitchen' },
  { id: 's4', label: 'Running Shoes', category: 'Sports' },
  { id: 's5', label: 'Laptop', category: 'Laptops' },
  { id: 's6', label: 'Mechanical Keyboard', category: 'Electronics' },
  { id: 's7', label: 'Vitamin C Serum', category: 'Beauty' },
  { id: 's8', label: 'Sunglasses', category: 'Accessories' },
];

export const FOOTER_COLUMNS: readonly FooterColumn[] = [
  {
    heading: 'Company',
    links: [
      { label: 'About Us', route: '/', fragment: 'why-shop-with-us' },
      { label: 'Contact Us', route: '/', fragment: 'newsletter-section' },
      { label: 'Careers', route: '/', fragment: 'brand-showcase' },
    ],
  },
  {
    heading: 'Customer Support',
    links: [
      { label: 'Help Center', route: '/', fragment: 'why-shop-with-us' },
      { label: 'Shipping Policy', route: '/', fragment: 'why-shop-with-us' },
      { label: 'Return Policy', route: '/', fragment: 'why-shop-with-us' },
      { label: 'Refund Policy', route: '/', fragment: 'why-shop-with-us' },
    ],
  },
  {
    heading: 'Shopping',
    links: [
      { label: 'All Products', route: '/products' },
      { label: 'Categories', route: '/', fragment: 'shop-by-category' },
      { label: 'Offers', route: '/products', queryParams: { discount: 'true' } },
      { label: 'New Arrivals', route: '/products', queryParams: { sort: 'newest' } },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Privacy Policy', route: '/not-found' },
      { label: 'Terms and Conditions', route: '/not-found' },
      { label: 'Cookie Policy', route: '/not-found' },
    ],
  },
];
