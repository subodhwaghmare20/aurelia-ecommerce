import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { USER_ROLES, isValidUserRole, type UserRole } from '../../../authorization/constants/roles';
import { permissionService } from '../../../authorization/services/permission.service';
import {
  DEFAULT_ACCOUNT_PREFERENCES,
  DEFAULT_NOTIFICATION_PREFERENCES,
  SUPPORTED_THEMES,
  type ThemePreference,
} from '../constants/account-preferences.constants';
import type {
  AccountPreferences,
  AccountStatus,
  NotificationPreferences,
  PublicUserDto,
  UserGender,
} from '../types/user.types';

export interface ProfileImageMetaDocument {
  storageProvider: 'local-dev' | 's3' | 'cloudinary' | 'none';
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
}

export interface UserDocument {
  _id: Types.ObjectId;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  profileImage: string;
  profileImageMeta: ProfileImageMetaDocument | null;
  dateOfBirth: Date | null;
  gender: UserGender | null;
  role?: UserRole;
  roles: UserRole[];
  authorizationVersion: number;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mobileVerified: boolean;
  passwordHash: string;
  passwordChangedAt: Date | null;
  failedLoginAttempts: number;
  lockoutUntil: Date | null;
  lockoutCount: number;
  lastLoginAt: Date | null;
  emailVerificationTokenHash: string | null;
  emailVerificationExpiresAt: Date | null;
  emailVerificationUsedAt: Date | null;
  passwordResetTokenHash: string | null;
  passwordResetExpiresAt: Date | null;
  passwordResetUsedAt: Date | null;
  preferences: AccountPreferences;
  notificationPreferences: NotificationPreferences;
  activatedAt: Date | null;
  lastActivityAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedUserDocument = HydratedDocument<UserDocument>;

const ProfileImageMetaSchema = new Schema<ProfileImageMetaDocument>(
  {
    storageProvider: {
      type: String,
      enum: ['local-dev', 's3', 'cloudinary', 'none'],
      default: 'none',
    },
    storageKey: { type: String, default: '', trim: true, maxlength: 300 },
    mimeType: { type: String, default: '', trim: true, maxlength: 100 },
    sizeBytes: { type: Number, default: 0, min: 0 },
    uploadedAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const UserSchema = new Schema<UserDocument>(
  {
    firstName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    mobileNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    profileImage: { type: String, default: '', trim: true, maxlength: 500 },
    profileImageMeta: { type: ProfileImageMetaSchema, default: null },
    dateOfBirth: { type: Date, default: null },
    gender: {
      type: String,
      enum: ['male', 'female', 'non_binary', 'prefer_not_to_say'],
      default: null,
    },
    roles: {
      type: [String],
      enum: [...USER_ROLES],
      default: ['customer'],
      validate: {
        validator: (value: unknown) =>
          Array.isArray(value) && value.length > 0 && value.every((r) => isValidUserRole(r)),
        message: 'At least one valid user role is required',
      },
    },
    authorizationVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    accountStatus: {
      type: String,
      enum: ['active', 'suspended', 'disabled'],
      default: 'active',
    },
    emailVerified: { type: Boolean, default: false },
    mobileVerified: { type: Boolean, default: false },

    passwordHash: { type: String, required: true, select: false },
    passwordChangedAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockoutUntil: { type: Date, default: null, select: false },
    lockoutCount: { type: Number, default: 0, select: false },
    lastLoginAt: { type: Date, default: null },

    emailVerificationTokenHash: { type: String, default: null, select: false },
    emailVerificationExpiresAt: { type: Date, default: null, select: false },
    emailVerificationUsedAt: { type: Date, default: null, select: false },

    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    passwordResetUsedAt: { type: Date, default: null, select: false },

    preferences: {
      preferredLanguage: {
        type: String,
        default: DEFAULT_ACCOUNT_PREFERENCES.preferredLanguage,
        trim: true,
        maxlength: 10,
      },
      preferredCurrency: {
        type: String,
        default: DEFAULT_ACCOUNT_PREFERENCES.preferredCurrency,
        trim: true,
        maxlength: 5,
      },
      themePreference: {
        type: String,
        enum: [...SUPPORTED_THEMES],
        default: DEFAULT_ACCOUNT_PREFERENCES.themePreference,
      },
      marketingEmails: { type: Boolean, default: false },
      notifications: {
        orderUpdates: { type: Boolean, default: true },
        promotions: { type: Boolean, default: false },
        securityAlerts: { type: Boolean, default: true },
      },
    },

    notificationPreferences: {
      inAppNotifications: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_PREFERENCES.inAppNotifications,
      },
      emailNotifications: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_PREFERENCES.emailNotifications,
      },
      orderUpdates: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.orderUpdates },
      shipmentUpdates: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.shipmentUpdates },
      returnUpdates: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.returnUpdates },
      supportUpdates: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.supportUpdates },
      promotionalEmails: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_PREFERENCES.promotionalEmails,
      },
      promotionalSms: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.promotionalSms },
      productAnnouncements: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_PREFERENCES.productAnnouncements,
      },
      securityAlerts: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFERENCES.securityAlerts },
    },

    activatedAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'users',
  },
);

UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ mobileNumber: 1 }, { unique: true });
UserSchema.index({ roles: 1, accountStatus: 1 });
UserSchema.index({ emailVerificationTokenHash: 1 }, { sparse: true });
UserSchema.index({ passwordResetTokenHash: 1 }, { sparse: true });
UserSchema.index({ accountStatus: 1, createdAt: -1 });
UserSchema.index({ createdAt: -1 });
UserSchema.index({ lastActivityAt: -1 });

export function extractUserRoles(user: Pick<UserDocument, 'roles' | 'role'>): readonly UserRole[] {
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    const valid = Array.from(new Set(user.roles.filter((r) => isValidUserRole(r))));
    if (valid.length > 0) {
      return valid;
    }
  }
  if (user.role && isValidUserRole(user.role)) {
    return [user.role];
  }
  return ['customer'];
}

export function mapUserToPublicDto(user: UserDocument): PublicUserDto {
  const roles = extractUserRoles(user);
  const primaryRole = permissionService.resolvePrimaryRole(roles);
  const permissions = permissionService.getPermissionsForRoles(roles);

  const notifPrefDoc = user.notificationPreferences;
  const legacyNotif = user.preferences?.notifications;
  const promotionalEmails =
    notifPrefDoc?.promotionalEmails ??
    legacyNotif?.promotions ??
    Boolean(user.preferences?.marketingEmails);
  const orderUpdates = notifPrefDoc?.orderUpdates ?? legacyNotif?.orderUpdates ?? true;
  const securityAlerts = notifPrefDoc?.securityAlerts ?? legacyNotif?.securityAlerts ?? true;
  const rawTheme = user.preferences?.themePreference as ThemePreference | undefined;
  const themePreference: ThemePreference =
    rawTheme && (SUPPORTED_THEMES as readonly string[]).includes(rawTheme) ? rawTheme : 'system';

  return {
    id: user._id.toString(),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    mobileNumber: user.mobileNumber,
    profileImage: user.profileImage || '',
    profileImageMeta: user.profileImageMeta
      ? {
          storageProvider: user.profileImageMeta.storageProvider,
          storageKey: user.profileImageMeta.storageKey,
          mimeType: user.profileImageMeta.mimeType,
          sizeBytes: user.profileImageMeta.sizeBytes,
          uploadedAt: user.profileImageMeta.uploadedAt.toISOString(),
        }
      : null,
    dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
    gender: user.gender ?? null,
    role: primaryRole,
    roles,
    permissions,
    accountStatus: user.accountStatus,
    emailVerified: Boolean(user.emailVerified),
    mobileVerified: Boolean(user.mobileVerified),
    preferences: {
      preferredLanguage:
        user.preferences?.preferredLanguage || DEFAULT_ACCOUNT_PREFERENCES.preferredLanguage,
      preferredCurrency:
        user.preferences?.preferredCurrency || DEFAULT_ACCOUNT_PREFERENCES.preferredCurrency,
      themePreference,
      marketingEmails: Boolean(user.preferences?.marketingEmails),
      notifications: {
        orderUpdates,
        promotions: legacyNotif?.promotions ?? promotionalEmails,
        securityAlerts,
      },
    },
    notificationPreferences: {
      inAppNotifications:
        notifPrefDoc?.inAppNotifications ?? DEFAULT_NOTIFICATION_PREFERENCES.inAppNotifications,
      emailNotifications:
        notifPrefDoc?.emailNotifications ?? DEFAULT_NOTIFICATION_PREFERENCES.emailNotifications,
      orderUpdates,
      shipmentUpdates:
        notifPrefDoc?.shipmentUpdates ?? DEFAULT_NOTIFICATION_PREFERENCES.shipmentUpdates,
      returnUpdates: notifPrefDoc?.returnUpdates ?? DEFAULT_NOTIFICATION_PREFERENCES.returnUpdates,
      supportUpdates:
        notifPrefDoc?.supportUpdates ?? DEFAULT_NOTIFICATION_PREFERENCES.supportUpdates,
      promotions: legacyNotif?.promotions ?? promotionalEmails,
      promotionalEmails,
      promotionalSms:
        notifPrefDoc?.promotionalSms ?? DEFAULT_NOTIFICATION_PREFERENCES.promotionalSms,
      productAnnouncements:
        notifPrefDoc?.productAnnouncements ?? DEFAULT_NOTIFICATION_PREFERENCES.productAnnouncements,
      securityAlerts,
    },
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    passwordChangedAt: user.passwordChangedAt ? user.passwordChangedAt.toISOString() : null,
    activatedAt: user.activatedAt ? user.activatedAt.toISOString() : null,
    lastActivityAt: user.lastActivityAt ? user.lastActivityAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export const UserModel = model<UserDocument>('User', UserSchema);
