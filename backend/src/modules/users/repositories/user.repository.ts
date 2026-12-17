import type { Types } from 'mongoose';
import type { UserRole } from '../../../authorization/constants/roles';
import { AuthAuditLogModel, type AuthAuditLogDocument } from '../models/auth-audit-log.model';
import {
  RefreshSessionModel,
  type RefreshSessionDocument,
  type SessionRevocationReason,
} from '../models/refresh-session.model';
import { UserModel, type ProfileImageMetaDocument, type UserDocument } from '../models/user.model';
import type {
  UpdateNotificationPreferencesInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
} from '../types/user.types';

export interface CreateCustomerData {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly passwordHash: string;
  readonly emailVerificationTokenHash: string;
  readonly emailVerificationExpiresAt: Date;
}

export class UserRepository {
  public async findById(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id).lean<UserDocument>().exec();
  }

  public async findByIdWithPassword(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id)
      .select('+passwordHash +failedLoginAttempts +lockoutUntil +lockoutCount')
      .lean<UserDocument>()
      .exec();
  }

  public async findByEmail(normalizedEmail: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: normalizedEmail }).lean<UserDocument>().exec();
  }

  public async findByIdentifierForLogin(identifier: string): Promise<UserDocument | null> {
    const query = identifier.includes('@')
      ? { email: identifier.toLowerCase() }
      : { mobileNumber: identifier };

    return UserModel.findOne(query)
      .select('+passwordHash +failedLoginAttempts +lockoutUntil +lockoutCount')
      .lean<UserDocument>()
      .exec();
  }

  public async findExistingByEmailOrMobile(
    normalizedEmail: string,
    normalizedMobile: string,
  ): Promise<UserDocument | null> {
    return UserModel.findOne({
      $or: [{ email: normalizedEmail }, { mobileNumber: normalizedMobile }],
    })
      .lean<UserDocument>()
      .exec();
  }

  public async createCustomer(data: CreateCustomerData): Promise<UserDocument> {
    const doc = await UserModel.create({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      mobileNumber: data.mobileNumber,
      passwordHash: data.passwordHash,
      emailVerificationTokenHash: data.emailVerificationTokenHash,
      emailVerificationExpiresAt: data.emailVerificationExpiresAt,
      emailVerificationUsedAt: null,
      roles: ['customer'],
      authorizationVersion: 1,
      activatedAt: new Date(),
      lastActivityAt: new Date(),
    });
    return doc.toObject();
  }

  public async findByVerificationTokenHash(tokenHash: string): Promise<UserDocument | null> {
    return UserModel.findOne({ emailVerificationTokenHash: tokenHash })
      .select('+emailVerificationTokenHash +emailVerificationExpiresAt +emailVerificationUsedAt')
      .lean<UserDocument>()
      .exec();
  }

  public async markEmailVerified(userId: Types.ObjectId): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          emailVerified: true,
          emailVerificationTokenHash: null,
          emailVerificationExpiresAt: null,
          emailVerificationUsedAt: new Date(),
          lastActivityAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async setEmailVerificationToken(
    userId: Types.ObjectId,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: expiresAt,
          emailVerificationUsedAt: null,
        },
      },
    ).exec();
  }

  public async recordFailedLogin(
    userId: Types.ObjectId,
    failedLoginAttempts: number,
    lockoutUntil: Date | null,
    lockoutCount: number,
  ): Promise<void> {
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          failedLoginAttempts,
          lockoutUntil,
          lockoutCount,
        },
      },
    ).exec();
  }

  public async recordSuccessfulLogin(userId: Types.ObjectId): Promise<UserDocument | null> {
    const now = new Date();
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          failedLoginAttempts: 0,
          lockoutUntil: null,
          lastLoginAt: now,
          lastActivityAt: now,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async setPasswordResetToken(
    userId: Types.ObjectId,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: expiresAt,
          passwordResetUsedAt: null,
        },
      },
    ).exec();
  }

  public async findByPasswordResetTokenHash(tokenHash: string): Promise<UserDocument | null> {
    return UserModel.findOne({ passwordResetTokenHash: tokenHash })
      .select('+passwordResetTokenHash +passwordResetExpiresAt +passwordResetUsedAt +passwordHash')
      .lean<UserDocument>()
      .exec();
  }

  public async updatePasswordAfterReset(
    userId: Types.ObjectId,
    newPasswordHash: string,
  ): Promise<UserDocument | null> {
    const now = new Date();
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: now,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordResetUsedAt: now,
          failedLoginAttempts: 0,
          lockoutUntil: null,
          lastActivityAt: now,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async updatePassword(userId: Types.ObjectId, newPasswordHash: string): Promise<void> {
    const now = new Date();
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: now,
          lastActivityAt: now,
        },
      },
    ).exec();
  }

  public async updateProfile(
    id: string,
    input: UpdateProfileInput,
    options?: {
      readonly emailVerification?: { readonly tokenHash: string; readonly expiresAt: Date };
      readonly resetMobileVerification?: boolean;
    },
  ): Promise<UserDocument | null> {
    const setPayload: Record<string, unknown> = {
      lastActivityAt: new Date(),
    };
    if (input.firstName !== undefined) setPayload['firstName'] = input.firstName;
    if (input.lastName !== undefined) setPayload['lastName'] = input.lastName;
    if (input.email !== undefined) setPayload['email'] = input.email;
    if (input.mobileNumber !== undefined) setPayload['mobileNumber'] = input.mobileNumber;
    if (input.profileImage !== undefined) setPayload['profileImage'] = input.profileImage;
    if (input.dateOfBirth !== undefined) {
      setPayload['dateOfBirth'] = input.dateOfBirth ? new Date(input.dateOfBirth) : null;
    }
    if (input.gender !== undefined) setPayload['gender'] = input.gender;

    if (options?.emailVerification) {
      setPayload['emailVerified'] = false;
      setPayload['emailVerificationTokenHash'] = options.emailVerification.tokenHash;
      setPayload['emailVerificationExpiresAt'] = options.emailVerification.expiresAt;
      setPayload['emailVerificationUsedAt'] = null;
    }

    if (options?.resetMobileVerification) {
      setPayload['mobileVerified'] = false;
    }

    if (input.preferences) {
      this.applyPreferencesToSetPayload(setPayload, input.preferences);
    }

    return UserModel.findByIdAndUpdate(
      id,
      { $set: setPayload },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async updatePreferences(
    id: string,
    prefs: UpdatePreferencesInput,
  ): Promise<UserDocument | null> {
    const setPayload: Record<string, unknown> = {
      lastActivityAt: new Date(),
    };
    this.applyPreferencesToSetPayload(setPayload, prefs);

    return UserModel.findByIdAndUpdate(
      id,
      { $set: setPayload },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async updateNotificationPreferences(
    id: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<UserDocument | null> {
    const setPayload: Record<string, unknown> = {
      lastActivityAt: new Date(),
    };

    if (input.inAppNotifications !== undefined) {
      setPayload['notificationPreferences.inAppNotifications'] = input.inAppNotifications;
    }
    if (input.emailNotifications !== undefined) {
      setPayload['notificationPreferences.emailNotifications'] = input.emailNotifications;
    }
    if (input.orderUpdates !== undefined) {
      setPayload['notificationPreferences.orderUpdates'] = input.orderUpdates;
      setPayload['preferences.notifications.orderUpdates'] = input.orderUpdates;
    }
    if (input.shipmentUpdates !== undefined) {
      setPayload['notificationPreferences.shipmentUpdates'] = input.shipmentUpdates;
    }
    if (input.returnUpdates !== undefined) {
      setPayload['notificationPreferences.returnUpdates'] = input.returnUpdates;
    }
    if (input.supportUpdates !== undefined) {
      setPayload['notificationPreferences.supportUpdates'] = input.supportUpdates;
    }
    const promoPref = input.promotionalEmails ?? input.marketingEmails;
    if (promoPref !== undefined) {
      setPayload['notificationPreferences.promotionalEmails'] = promoPref;
      setPayload['preferences.notifications.promotions'] = promoPref;
      setPayload['preferences.marketingEmails'] = promoPref;
    }
    if (input.promotionalSms !== undefined) {
      setPayload['notificationPreferences.promotionalSms'] = input.promotionalSms;
    }
    if (input.productAnnouncements !== undefined) {
      setPayload['notificationPreferences.productAnnouncements'] = input.productAnnouncements;
    }
    if (input.securityAlerts !== undefined) {
      setPayload['notificationPreferences.securityAlerts'] = input.securityAlerts;
      setPayload['preferences.notifications.securityAlerts'] = input.securityAlerts;
    }

    return UserModel.findByIdAndUpdate(
      id,
      { $set: setPayload },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async updateProfileImage(
    id: string,
    profileImage: string,
    profileImageMeta: ProfileImageMetaDocument | null,
  ): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      id,
      {
        $set: {
          profileImage,
          profileImageMeta,
          lastActivityAt: new Date(),
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async listRecentSecurityActivity(
    userId: string,
    limit = 15,
  ): Promise<readonly AuthAuditLogDocument[]> {
    return AuthAuditLogModel.find({
      $or: [{ customerId: userId }, { actorUserId: userId }],
    })
      .sort({ createdAt: -1 })
      .limit(Math.min(30, Math.max(1, limit)))
      .lean<AuthAuditLogDocument[]>()
      .exec();
  }

  private applyPreferencesToSetPayload(
    setPayload: Record<string, unknown>,
    prefs: UpdatePreferencesInput,
  ): void {
    if (prefs.preferredLanguage !== undefined) {
      setPayload['preferences.preferredLanguage'] = prefs.preferredLanguage;
    }
    if (prefs.preferredCurrency !== undefined) {
      setPayload['preferences.preferredCurrency'] = prefs.preferredCurrency;
    }
    if (prefs.themePreference !== undefined) {
      setPayload['preferences.themePreference'] = prefs.themePreference;
    }
    if (prefs.marketingEmails !== undefined) {
      setPayload['preferences.marketingEmails'] = prefs.marketingEmails;
      setPayload['notificationPreferences.promotionalEmails'] = prefs.marketingEmails;
    }
    if (prefs.notifications) {
      const n = prefs.notifications;
      if (n.orderUpdates !== undefined) {
        setPayload['preferences.notifications.orderUpdates'] = n.orderUpdates;
        setPayload['notificationPreferences.orderUpdates'] = n.orderUpdates;
      }
      if (n.promotions !== undefined) {
        setPayload['preferences.notifications.promotions'] = n.promotions;
        setPayload['notificationPreferences.promotionalEmails'] = n.promotions;
      }
      if (n.securityAlerts !== undefined) {
        setPayload['preferences.notifications.securityAlerts'] = n.securityAlerts;
        setPayload['notificationPreferences.securityAlerts'] = n.securityAlerts;
      }
    }
  }

  public async listActiveSessions(customerId: string): Promise<readonly RefreshSessionDocument[]> {
    const now = new Date();
    return RefreshSessionModel.find({
      customerId,
      revokedAt: null,
      expiresAt: { $gt: now },
    })
      .sort({ lastUsedAt: -1 })
      .lean<RefreshSessionDocument[]>()
      .exec();
  }

  public async revokeSessionByIdForCustomer(
    sessionId: string,
    customerId: string,
    reason: SessionRevocationReason,
  ): Promise<boolean> {
    const result = await RefreshSessionModel.updateOne(
      { _id: sessionId, customerId, revokedAt: null },
      { $set: { revokedAt: new Date(), revocationReason: reason } },
    ).exec();
    return result.modifiedCount > 0;
  }

  public async countActiveSuperAdmins(): Promise<number> {
    return UserModel.countDocuments({
      roles: 'super_admin',
      accountStatus: 'active',
    }).exec();
  }

  public async countActiveSuperAdminsExcluding(excludedUserId: string): Promise<number> {
    return UserModel.countDocuments({
      _id: { $ne: excludedUserId },
      roles: 'super_admin',
      accountStatus: 'active',
    }).exec();
  }

  public async updateRolesAndBumpVersion(
    userId: string,
    roles: readonly UserRole[],
  ): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: { roles: [...roles], lastActivityAt: new Date() },
        $inc: { authorizationVersion: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<UserDocument>()
      .exec();
  }

  public async listUsersSafe(options: {
    readonly customerOnly?: boolean;
    readonly page: number;
    readonly limit: number;
  }): Promise<{ readonly users: readonly UserDocument[]; readonly total: number }> {
    const filter: Record<string, unknown> = options.customerOnly ? { roles: 'customer' } : {};
    const skip = (options.page - 1) * options.limit;
    const [users, total] = await Promise.all([
      UserModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(options.limit)
        .lean<UserDocument[]>()
        .exec(),
      UserModel.countDocuments(filter).exec(),
    ]);
    return { users, total };
  }
}
