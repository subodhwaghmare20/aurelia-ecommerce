import type { Permission, UserRole } from '../authorization/models/authorization.models';

export type AccountStatus = 'active' | 'suspended' | 'disabled';
export type { Permission, UserRole };
export type UserGender = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface NotificationPreferences {
  readonly inAppNotifications?: boolean;
  readonly emailNotifications?: boolean;
  readonly orderUpdates: boolean;
  readonly shipmentUpdates?: boolean;
  readonly returnUpdates?: boolean;
  readonly supportUpdates?: boolean;
  readonly promotions: boolean;
  readonly promotionalEmails?: boolean;
  readonly promotionalSms?: boolean;
  readonly productAnnouncements?: boolean;
  readonly securityAlerts: boolean;
}

export interface AccountPreferences {
  readonly preferredLanguage: string;
  readonly preferredCurrency: string;
  readonly themePreference?: ThemePreference;
  readonly marketingEmails: boolean;
  readonly notifications: {
    readonly orderUpdates: boolean;
    readonly promotions: boolean;
    readonly securityAlerts: boolean;
  };
}

export interface ProfileImageMeta {
  readonly storageProvider: 'local-dev' | 's3' | 'none';
  readonly storageKey: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly uploadedAt: string;
}

export interface PublicUser {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly profileImage: string;
  readonly profileImageMeta?: ProfileImageMeta | null;
  readonly dateOfBirth: string | null;
  readonly gender: UserGender | null;
  readonly role: UserRole;
  readonly roles?: readonly UserRole[];
  readonly permissions?: readonly Permission[];
  readonly accountStatus: AccountStatus;
  readonly emailVerified: boolean;
  readonly mobileVerified: boolean;
  readonly preferences: AccountPreferences;
  readonly notificationPreferences?: NotificationPreferences;
  readonly lastLoginAt: string | null;
  readonly passwordChangedAt: string | null;
  readonly activatedAt: string | null;
  readonly lastActivityAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserSession {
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

export interface RegisterRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly password: string;
  readonly confirmPassword: string;
  readonly acceptedTerms: boolean;
}

export interface LoginRequest {
  readonly identifier: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

export interface VerifyEmailRequest {
  readonly token: string;
}

export interface ResendVerificationRequest {
  readonly email: string;
}

export interface ForgotPasswordRequest {
  readonly email: string;
}

export interface ResetPasswordRequest {
  readonly token: string;
  readonly newPassword: string;
  readonly confirmNewPassword: string;
}

export interface ChangePasswordRequest {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmNewPassword: string;
}

export interface RegisterResponseData {
  readonly user: PublicUser;
  readonly verificationEmailSent: boolean;
  readonly csrfToken?: string;
}

export interface AuthSessionData {
  readonly user: PublicUser;
  readonly requiresEmailVerification: boolean;
  readonly csrfToken?: string;
}
