export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
] as const;

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', label: 'Indian Rupee (INR)' },
  { code: 'USD', label: 'US Dollar (USD)' },
] as const;

export const SUPPORTED_THEMES = ['system', 'light', 'dark'] as const;

export const SUPPORTED_COUNTRY_CODES = [
  { code: '+91', country: 'IN', label: 'India (+91)', minDigits: 10, maxDigits: 10 },
  { code: '+1', country: 'US', label: 'United States / Canada (+1)', minDigits: 10, maxDigits: 10 },
  { code: '+44', country: 'GB', label: 'United Kingdom (+44)', minDigits: 9, maxDigits: 10 },
  { code: '+971', country: 'AE', label: 'United Arab Emirates (+971)', minDigits: 9, maxDigits: 9 },
] as const;

export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];
export type SupportedCurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]['code'];
export type ThemePreference = (typeof SUPPORTED_THEMES)[number];

export const DEFAULT_ACCOUNT_PREFERENCES = {
  preferredLanguage: 'en' as SupportedLanguageCode,
  preferredCurrency: 'INR' as SupportedCurrencyCode,
  themePreference: 'system' as ThemePreference,
  marketingEmails: false,
} as const;

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  inAppNotifications: true,
  emailNotifications: true,
  orderUpdates: true,
  shipmentUpdates: true,
  returnUpdates: true,
  supportUpdates: true,
  promotionalEmails: false,
  promotionalSms: false,
  productAnnouncements: false,
  securityAlerts: true,
} as const;
