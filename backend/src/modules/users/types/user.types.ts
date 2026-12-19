import type { Permission } from '../../../authorization/constants/permissions';
import type { UserRole } from '../../../authorization/constants/roles';
import type {
  SupportedCurrencyCode,
  SupportedLanguageCode,
  ThemePreference,
} from '../constants/account-preferences.constants';

export type AccountStatus = 'active' | 'suspended' | 'disabled';
export type { UserRole };
export type UserGender = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';

export interface NotificationPreferences {
  readonly inAppNotifications: boolean;
  readonly emailNotifications: boolean;
  readonly orderUpdates: boolean;
  readonly shipmentUpdates: boolean;
  readonly returnUpdates: boolean;
  readonly supportUpdates: boolean;
  readonly promotions: boolean;
  readonly promotionalEmails: boolean;
  readonly promotionalSms: boolean;
  readonly productAnnouncements: boolean;
  readonly securityAlerts: boolean;
}

export interface AccountPreferences {
  readonly preferredLanguage: string;
  readonly preferredCurrency: string;
  readonly themePreference: ThemePreference;
  readonly marketingEmails: boolean;
  readonly notifications: {
    readonly orderUpdates: boolean;
    readonly promotions: boolean;
    readonly securityAlerts: boolean;
  };
}

export interface ProfileImageMetaDto {
  readonly storageProvider: 'local-dev' | 's3' | 'cloudinary' | 'none';
  readonly storageKey: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly uploadedAt: string;
}

export interface PublicUserDto {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly profileImage: string;
  readonly profileImageMeta: ProfileImageMetaDto | null;
  readonly dateOfBirth: string | null;
  readonly gender: UserGender | null;
  readonly role: UserRole;
  readonly roles: readonly UserRole[];
  readonly permissions: readonly Permission[];
  readonly accountStatus: AccountStatus;
  readonly emailVerified: boolean;
  readonly mobileVerified: boolean;
  readonly preferences: AccountPreferences;
  readonly notificationPreferences: NotificationPreferences;
  readonly lastLoginAt: string | null;
  readonly passwordChangedAt: string | null;
  readonly activatedAt: string | null;
  readonly lastActivityAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpdateProfileInput {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly mobileNumber?: string;
  readonly profileImage?: string;
  readonly dateOfBirth?: string | null;
  readonly gender?: UserGender | null;
  readonly preferences?: UpdatePreferencesInput;
}

export interface UpdatePreferencesInput {
  readonly preferredLanguage?: SupportedLanguageCode;
  readonly preferredCurrency?: SupportedCurrencyCode;
  readonly themePreference?: ThemePreference;
  readonly marketingEmails?: boolean;
  readonly notifications?: Partial<{
    readonly orderUpdates: boolean;
    readonly promotions: boolean;
    readonly securityAlerts: boolean;
  }>;
}

export interface UpdateNotificationPreferencesInput {
  readonly inAppNotifications?: boolean;
  readonly emailNotifications?: boolean;
  readonly orderUpdates?: boolean;
  readonly shipmentUpdates?: boolean;
  readonly returnUpdates?: boolean;
  readonly supportUpdates?: boolean;
  readonly promotionalEmails?: boolean;
  readonly marketingEmails?: boolean;
  readonly promotionalSms?: boolean;
  readonly productAnnouncements?: boolean;
  readonly securityAlerts?: boolean;
}

export interface UserSessionDto {
  readonly id: string;
  readonly tokenFamilyId: string;
  readonly deviceLabel: string;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly createdAt: string;
  readonly lastUsedAt: string;
  readonly expiresAt: string;
  readonly isCurrent: boolean;
}

export interface SecurityActivityItemDto {
  readonly id: string;
  readonly eventType: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason: string;
  readonly ipAddress: string;
  readonly createdAt: string;
}

export interface AccountSummaryDto {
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
