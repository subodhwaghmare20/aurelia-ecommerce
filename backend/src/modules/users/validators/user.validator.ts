import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import {
  SUPPORTED_COUNTRY_CODES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_THEMES,
  type SupportedCurrencyCode,
  type SupportedLanguageCode,
  type ThemePreference,
} from '../constants/account-preferences.constants';
import type {
  UpdateNotificationPreferencesInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
  UserGender,
} from '../types/user.types';

const ALLOWED_PROFILE_FIELDS = new Set([
  'firstName',
  'lastName',
  'email',
  'mobileNumber',
  'profileImage',
  'dateOfBirth',
  'gender',
  'preferences',
]);

const ALLOWED_PREFERENCE_FIELDS = new Set([
  'preferredLanguage',
  'preferredCurrency',
  'themePreference',
  'marketingEmails',
  'notifications',
]);

const ALLOWED_NOTIFICATION_PREF_FIELDS = new Set([
  'inAppNotifications',
  'emailNotifications',
  'orderUpdates',
  'shipmentUpdates',
  'returnUpdates',
  'supportUpdates',
  'promotionalEmails',
  'marketingEmails',
  'promotionalSms',
  'productAnnouncements',
  'securityAlerts',
]);

const ALLOWED_GENDERS = new Set<UserGender>(['male', 'female', 'non_binary', 'prefer_not_to_say']);
const ALLOWED_LANGUAGES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));
const ALLOWED_CURRENCIES = new Set<string>(SUPPORTED_CURRENCIES.map((c) => c.code));
const ALLOWED_THEMES = new Set<string>(SUPPORTED_THEMES);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function assertPlainObject(value: unknown, fieldName = 'payload'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${fieldName} format`);
  }
  return value as Record<string, unknown>;
}

export function normalizeMobileNumber(raw: string): string {
  return raw.trim().replace(/[\s\-()]/g, '');
}

export function isValidMobileNumber(raw: string): boolean {
  const normalized = normalizeMobileNumber(raw);
  if (!/^\+?[1-9]\d{7,14}$/.test(normalized)) {
    return false;
  }

  // Apply configurable country-code length strategy when matching configured prefixes
  for (const cfg of SUPPORTED_COUNTRY_CODES) {
    if (normalized.startsWith(cfg.code)) {
      const subscriberDigits = normalized.slice(cfg.code.length);
      return (
        /^\d+$/.test(subscriberDigits) &&
        subscriberDigits.length >= cfg.minDigits &&
        subscriberDigits.length <= cfg.maxDigits
      );
    }
  }

  return true;
}

export function validatePreferencesObject(prefs: Record<string, unknown>): UpdatePreferencesInput {
  const errors: ApiErrorDetail[] = [];

  for (const key of Object.keys(prefs)) {
    if (!ALLOWED_PREFERENCE_FIELDS.has(key)) {
      errors.push({
        field: key,
        message: `Preference field "${key}" is not supported`,
      });
    }
  }

  const prefUpdate: {
    preferredLanguage?: SupportedLanguageCode;
    preferredCurrency?: SupportedCurrencyCode;
    themePreference?: ThemePreference;
    marketingEmails?: boolean;
    notifications?: UpdatePreferencesInput['notifications'];
  } = {};

  if ('preferredLanguage' in prefs) {
    if (
      typeof prefs['preferredLanguage'] !== 'string' ||
      !ALLOWED_LANGUAGES.has(prefs['preferredLanguage'])
    ) {
      errors.push({ field: 'preferredLanguage', message: 'Unsupported language' });
    } else {
      prefUpdate.preferredLanguage = prefs['preferredLanguage'] as SupportedLanguageCode;
    }
  }

  if ('preferredCurrency' in prefs) {
    if (
      typeof prefs['preferredCurrency'] !== 'string' ||
      !ALLOWED_CURRENCIES.has(prefs['preferredCurrency'])
    ) {
      errors.push({ field: 'preferredCurrency', message: 'Unsupported currency' });
    } else {
      prefUpdate.preferredCurrency = prefs['preferredCurrency'] as SupportedCurrencyCode;
    }
  }

  if ('themePreference' in prefs) {
    if (
      typeof prefs['themePreference'] !== 'string' ||
      !ALLOWED_THEMES.has(prefs['themePreference'])
    ) {
      errors.push({ field: 'themePreference', message: 'Unsupported theme preference' });
    } else {
      prefUpdate.themePreference = prefs['themePreference'] as ThemePreference;
    }
  }

  if ('marketingEmails' in prefs) {
    if (typeof prefs['marketingEmails'] !== 'boolean') {
      errors.push({ field: 'marketingEmails', message: 'Must be a boolean' });
    } else {
      prefUpdate.marketingEmails = prefs['marketingEmails'];
    }
  }

  if ('notifications' in prefs && prefs['notifications'] !== undefined) {
    const notif = assertPlainObject(prefs['notifications'], 'notifications');
    const notifUpdate: {
      orderUpdates?: boolean;
      promotions?: boolean;
      securityAlerts?: boolean;
    } = {};
    for (const nKey of ['orderUpdates', 'promotions', 'securityAlerts'] as const) {
      if (nKey in notif) {
        if (typeof notif[nKey] !== 'boolean') {
          errors.push({ field: `notifications.${nKey}`, message: 'Must be a boolean' });
        } else {
          notifUpdate[nKey] = notif[nKey];
        }
      }
    }
    prefUpdate.notifications = notifUpdate;
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Preferences validation failed', errors);
  }

  return prefUpdate;
}

export function validatePreferencesUpdate(body: unknown): UpdatePreferencesInput {
  return validatePreferencesObject(assertPlainObject(body, 'preferences'));
}

export function validateNotificationPreferencesUpdate(
  body: unknown,
): UpdateNotificationPreferencesInput {
  const obj = assertPlainObject(body, 'notificationPreferences');
  const errors: ApiErrorDetail[] = [];

  for (const key of Object.keys(obj)) {
    if (!ALLOWED_NOTIFICATION_PREF_FIELDS.has(key)) {
      errors.push({
        field: key,
        message: `Notification preference "${key}" is not supported`,
      });
    }
  }

  const update: {
    inAppNotifications?: boolean;
    emailNotifications?: boolean;
    orderUpdates?: boolean;
    shipmentUpdates?: boolean;
    returnUpdates?: boolean;
    supportUpdates?: boolean;
    promotionalEmails?: boolean;
    marketingEmails?: boolean;
    promotionalSms?: boolean;
    productAnnouncements?: boolean;
    securityAlerts?: boolean;
  } = {};

  for (const key of ALLOWED_NOTIFICATION_PREF_FIELDS) {
    if (key in obj) {
      if (typeof obj[key] !== 'boolean') {
        errors.push({ field: key, message: `${key} must be a boolean` });
      } else {
        (update as Record<string, boolean>)[key] = obj[key];
      }
    }
  }

  if (errors.length > 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Notification preferences validation failed',
      errors,
    );
  }

  return update;
}

export function validateProfileUpdate(body: unknown): UpdateProfileInput {
  const obj = assertPlainObject(body);
  const errors: ApiErrorDetail[] = [];

  for (const key of Object.keys(obj)) {
    if (!ALLOWED_PROFILE_FIELDS.has(key)) {
      errors.push({
        field: key,
        message: `Field "${key}" is protected or not allowed to be modified`,
      });
    }
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Profile update rejected protected fields', errors);
  }

  const update: {
    firstName?: string;
    lastName?: string;
    email?: string;
    mobileNumber?: string;
    profileImage?: string;
    dateOfBirth?: string | null;
    gender?: UserGender | null;
    preferences?: UpdatePreferencesInput;
  } = {};

  if ('firstName' in obj) {
    if (typeof obj['firstName'] !== 'string' || obj['firstName'].trim().length < 2) {
      errors.push({ field: 'firstName', message: 'First name must be at least 2 characters' });
    } else if (obj['firstName'].trim().length > 80) {
      errors.push({ field: 'firstName', message: 'First name cannot exceed 80 characters' });
    } else {
      update.firstName = obj['firstName'].trim();
    }
  }

  if ('lastName' in obj) {
    if (typeof obj['lastName'] !== 'string' || obj['lastName'].trim().length < 2) {
      errors.push({ field: 'lastName', message: 'Last name must be at least 2 characters' });
    } else if (obj['lastName'].trim().length > 80) {
      errors.push({ field: 'lastName', message: 'Last name cannot exceed 80 characters' });
    } else {
      update.lastName = obj['lastName'].trim();
    }
  }

  if ('email' in obj) {
    if (typeof obj['email'] !== 'string') {
      errors.push({ field: 'email', message: 'Email address must be a string' });
    } else {
      const normalizedEmail = obj['email'].trim().toLowerCase();
      if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
        errors.push({ field: 'email', message: 'Enter a valid email address' });
      } else {
        update.email = normalizedEmail;
      }
    }
  }

  if ('mobileNumber' in obj) {
    if (typeof obj['mobileNumber'] !== 'string' || !isValidMobileNumber(obj['mobileNumber'])) {
      errors.push({
        field: 'mobileNumber',
        message: 'Enter a valid mobile number with country code',
      });
    } else {
      update.mobileNumber = normalizeMobileNumber(obj['mobileNumber']);
    }
  }

  if ('profileImage' in obj) {
    if (typeof obj['profileImage'] !== 'string') {
      errors.push({ field: 'profileImage', message: 'Profile image must be a string URL' });
    } else {
      const trimmed = obj['profileImage'].trim();
      if (trimmed.length > 500) {
        errors.push({ field: 'profileImage', message: 'Profile image URL too long' });
      } else if (trimmed.length > 0 && !/^(https?:\/\/|\/images\/|\/uploads\/)/i.test(trimmed)) {
        errors.push({ field: 'profileImage', message: 'Profile image must be a valid URL' });
      } else {
        update.profileImage = trimmed;
      }
    }
  }

  if ('dateOfBirth' in obj) {
    if (obj['dateOfBirth'] === null || obj['dateOfBirth'] === '') {
      update.dateOfBirth = null;
    } else if (typeof obj['dateOfBirth'] !== 'string') {
      errors.push({ field: 'dateOfBirth', message: 'Date of birth must be an ISO date string' });
    } else {
      const parsed = new Date(obj['dateOfBirth']);
      if (Number.isNaN(parsed.getTime()) || parsed > new Date()) {
        errors.push({ field: 'dateOfBirth', message: 'Enter a valid past date of birth' });
      } else {
        update.dateOfBirth = parsed.toISOString().slice(0, 10);
      }
    }
  }

  if ('gender' in obj) {
    if (obj['gender'] === null || obj['gender'] === '') {
      update.gender = null;
    } else if (
      typeof obj['gender'] !== 'string' ||
      !ALLOWED_GENDERS.has(obj['gender'] as UserGender)
    ) {
      errors.push({ field: 'gender', message: 'Invalid gender selection' });
    } else {
      update.gender = obj['gender'] as UserGender;
    }
  }

  if ('preferences' in obj) {
    update.preferences = validatePreferencesObject(
      assertPlainObject(obj['preferences'], 'preferences'),
    );
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Validation failed', errors);
  }

  return update;
}
