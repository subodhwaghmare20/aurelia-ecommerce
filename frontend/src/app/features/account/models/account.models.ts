import type {
  AccountPreferences,
  NotificationPreferences,
  Permission,
  PublicUser,
  ThemePreference,
  UserGender,
  UserSession,
} from '../../../core/models/auth.model';

export interface AccountSummary {
  readonly totalOrders: number | null;
  readonly pendingOrders: number | null;
  readonly completedOrders: number | null;
  readonly wishlistItems: number | null;
  readonly modulesEnabled: {
    readonly orders: boolean;
    readonly wishlist: boolean;
  };
  readonly profileCompletion: {
    readonly percentage: number;
    readonly missingFields: readonly string[];
  };
}

export interface ProfileOverviewResponse {
  readonly user: PublicUser;
  readonly accountSummary: AccountSummary;
}

export interface ProfileUpdatePayload {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly mobileNumber?: string;
  readonly dateOfBirth?: string | null;
  readonly gender?: UserGender | null;
}

export interface ProfileUpdateResponse {
  readonly user: PublicUser;
  readonly emailVerificationDispatched: boolean;
}

export interface PreferencesOptionItem {
  readonly code: string;
  readonly label: string;
}

export interface PreferencesDataResponse {
  readonly preferences: AccountPreferences;
  readonly supportedOptions: {
    readonly languages: readonly PreferencesOptionItem[];
    readonly currencies: readonly PreferencesOptionItem[];
    readonly themes: readonly ThemePreference[];
  };
}

export interface PreferencesUpdatePayload {
  readonly preferredLanguage?: string;
  readonly preferredCurrency?: string;
  readonly themePreference?: ThemePreference;
  readonly marketingEmails?: boolean;
}

export interface NotificationPreferencesUpdatePayload {
  readonly inAppNotifications?: boolean;
  readonly emailNotifications?: boolean;
  readonly orderUpdates?: boolean;
  readonly shipmentUpdates?: boolean;
  readonly returnUpdates?: boolean;
  readonly supportUpdates?: boolean;
  readonly promotionalEmails?: boolean;
  readonly promotionalSms?: boolean;
  readonly productAnnouncements?: boolean;
  readonly securityAlerts?: boolean;
}

export interface SecurityActivityItem {
  readonly id: string;
  readonly eventType: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason: string;
  readonly ipAddress: string;
  readonly createdAt: string;
}

export interface SecurityOverviewResponse {
  readonly emailVerified: boolean;
  readonly mobileVerified: boolean;
  readonly lastLoginAt: string | null;
  readonly passwordChangedAt: string | null;
  readonly sessions: readonly UserSession[];
  readonly recentActivity: readonly SecurityActivityItem[];
}

export interface AccountNavItem {
  readonly id: string;
  readonly label: string;
  readonly route?: string;
  readonly icon:
    | 'overview'
    | 'profile'
    | 'orders'
    | 'wishlist'
    | 'recent'
    | 'addresses'
    | 'security'
    | 'notifications'
    | 'preferences';
  readonly requiredPermission?: Permission;
  readonly placeholderModule?: string;
}

export interface CountryCodeOption {
  readonly code: string;
  readonly label: string;
  readonly minDigits: number;
  readonly maxDigits: number;
}

export const ACCOUNT_COUNTRY_CODES: readonly CountryCodeOption[] = [
  { code: '+91', label: 'IN (+91)', minDigits: 10, maxDigits: 10 },
  { code: '+1', label: 'US (+1)', minDigits: 10, maxDigits: 10 },
  { code: '+44', label: 'UK (+44)', minDigits: 9, maxDigits: 10 },
  { code: '+971', label: 'AE (+971)', minDigits: 9, maxDigits: 9 },
] as const;

export type { NotificationPreferences };
