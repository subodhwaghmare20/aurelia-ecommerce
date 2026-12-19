import mongoose from 'mongoose';
import { wishlistRepository } from '../../../features/wishlist/repositories/wishlist.repository';
import { orderRepository } from '../../../features/orders/repositories/order.repository';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { validateProfileImageBuffer } from '../../../storage/image-upload.util';
import { localStorageProvider } from '../../../storage/local-storage.provider';
import { ApiError } from '../../../utils/api-error.util';
import { sessionRepository } from '../../auth/repositories/session.repository';
import { emailService, maskEmailForLogs } from '../../auth/services/email.service';
import { tokenService } from '../../auth/services/token.service';
import type { RequestContextMeta } from '../../auth/types/auth.types';
import {
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_THEMES,
} from '../constants/account-preferences.constants';
import { mapUserToPublicDto } from '../models/user.model';
import { UserRepository } from '../repositories/user.repository';
import type {
  AccountSummaryDto,
  PublicUserDto,
  SecurityActivityItemDto,
  UpdateNotificationPreferencesInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
  UserSessionDto,
} from '../types/user.types';

export class UserService {
  constructor(private readonly userRepository: UserRepository = new UserRepository()) {}

  public async getProfile(userId: string): Promise<PublicUserDto> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    return mapUserToPublicDto(user);
  }

  public computeAccountSummary(
    user: PublicUserDto,
    wishlistItemsCount = 0,
    orderStats: {
      readonly totalOrders: number;
      readonly pendingOrders: number;
      readonly completedOrders: number;
    } = { totalOrders: 0, pendingOrders: 0, completedOrders: 0 },
  ): AccountSummaryDto {
    const checks: ReadonlyArray<{ readonly label: string; readonly completed: boolean }> = [
      { label: 'First name', completed: Boolean(user.firstName.trim()) },
      { label: 'Last name', completed: Boolean(user.lastName.trim()) },
      { label: 'Email verified', completed: user.emailVerified },
      { label: 'Mobile number added', completed: Boolean(user.mobileNumber.trim()) },
      { label: 'Profile photo', completed: Boolean(user.profileImage.trim()) },
      { label: 'Date of birth', completed: Boolean(user.dateOfBirth) },
    ];

    const completedCount = checks.filter((c) => c.completed).length;
    const percentage = Math.round((completedCount / checks.length) * 100);
    const missingFields = checks.filter((c) => !c.completed).map((c) => c.label);

    return {
      totalOrders: orderStats.totalOrders,
      pendingOrders: orderStats.pendingOrders,
      completedOrders: orderStats.completedOrders,
      wishlistItems: wishlistItemsCount,
      modulesEnabled: {
        orders: true,
        wishlist: true,
      },
      profileCompletion: {
        percentage,
        missingFields,
      },
    };
  }

  public async getProfileWithSummary(userId: string): Promise<{
    readonly user: PublicUserDto;
    readonly accountSummary: AccountSummaryDto;
  }> {
    const [user, wishlistItemsCount, orderStats] = await Promise.all([
      this.getProfile(userId),
      wishlistRepository.countByUser(userId),
      orderRepository.countStatsByUser(userId),
    ]);
    return {
      user,
      accountSummary: this.computeAccountSummary(user, wishlistItemsCount, orderStats),
    };
  }

  public async updateProfile(
    userId: string,
    input: UpdateProfileInput,
    meta: RequestContextMeta,
  ): Promise<{
    readonly user: PublicUserDto;
    readonly emailVerificationDispatched: boolean;
  }> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const current = await this.userRepository.findById(userId);
    if (!current) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    const emailChanged = input.email !== undefined && input.email !== current.email;
    const mobileChanged =
      input.mobileNumber !== undefined && input.mobileNumber !== current.mobileNumber;

    if (emailChanged && input.email) {
      const existingByEmail = await this.userRepository.findByEmail(input.email);
      if (existingByEmail && existingByEmail._id.toString() !== userId) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'Email address is already associated with another account',
        );
      }
    }

    if (mobileChanged && input.mobileNumber) {
      const existingByMobile = await this.userRepository.findByIdentifierForLogin(
        input.mobileNumber,
      );
      if (existingByMobile && existingByMobile._id.toString() !== userId) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          'Mobile number is already associated with another account',
        );
      }
    }

    let rawEmailToken: string | null = null;
    let emailVerification: { tokenHash: string; expiresAt: Date } | undefined;

    if (emailChanged) {
      rawEmailToken = tokenService.generateOpaqueToken();
      emailVerification = {
        tokenHash: tokenService.hashOpaqueToken(rawEmailToken),
        expiresAt: new Date(Date.now() + envConfig.emailVerificationExpiryMs),
      };
    }

    const updated = await this.userRepository.updateProfile(userId, input, {
      emailVerification,
      resetMobileVerification: mobileChanged,
    });

    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    let emailVerificationDispatched = false;
    if (emailChanged && rawEmailToken) {
      const delivery = await emailService.sendVerificationEmail(
        updated.email,
        updated.firstName,
        rawEmailToken,
      );
      emailVerificationDispatched = delivery.delivered;
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'profile_update',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: emailChanged
        ? 'Updated profile and initiated re-verification for new email'
        : 'Updated customer profile',
    });

    return {
      user: mapUserToPublicDto(updated),
      emailVerificationDispatched,
    };
  }

  public async uploadProfileImage(
    userId: string,
    file: {
      readonly originalName: string;
      readonly mimeType: string;
      readonly buffer: Buffer;
    },
    meta: RequestContextMeta,
  ): Promise<PublicUserDto> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const current = await this.userRepository.findById(userId);
    if (!current) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    const validated = validateProfileImageBuffer({
      originalName: file.originalName,
      declaredMimeType: file.mimeType,
      buffer: file.buffer,
    });

    const stored = await localStorageProvider.saveAvatar(validated);

    if (
      current.profileImageMeta?.storageProvider &&
      current.profileImageMeta.storageProvider !== 'none' &&
      current.profileImageMeta.storageKey
    ) {
      await localStorageProvider.deleteObject(current.profileImageMeta.storageKey);
    }

    const updated = await this.userRepository.updateProfileImage(userId, stored.publicUrl, {
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedAt: new Date(),
    });

    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'profile_update',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: 'Updated profile image',
    });

    return mapUserToPublicDto(updated);
  }

  public async deleteProfileImage(
    userId: string,
    meta: RequestContextMeta,
  ): Promise<PublicUserDto> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const current = await this.userRepository.findById(userId);
    if (!current) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    if (
      current.profileImageMeta?.storageProvider &&
      current.profileImageMeta.storageProvider !== 'none' &&
      current.profileImageMeta.storageKey
    ) {
      await localStorageProvider.deleteObject(current.profileImageMeta.storageKey);
    }

    const updated = await this.userRepository.updateProfileImage(userId, '', null);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'profile_update',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: 'Removed profile image',
    });

    return mapUserToPublicDto(updated);
  }

  public async getPreferences(userId: string) {
    const user = await this.getProfile(userId);
    return {
      preferences: user.preferences,
      supportedOptions: {
        languages: SUPPORTED_LANGUAGES,
        currencies: SUPPORTED_CURRENCIES,
        themes: SUPPORTED_THEMES,
      },
    };
  }

  public async updatePreferences(
    userId: string,
    input: UpdatePreferencesInput,
    meta: RequestContextMeta,
  ) {
    const updated = await this.userRepository.updatePreferences(userId, input);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    const dto = mapUserToPublicDto(updated);
    await sessionRepository.recordAuditEvent({
      eventType: 'profile_update',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: 'Updated account preferences',
    });

    return { preferences: dto.preferences, user: dto };
  }

  public async getNotificationPreferences(userId: string) {
    const user = await this.getProfile(userId);
    return { notificationPreferences: user.notificationPreferences };
  }

  public async updateNotificationPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
    meta: RequestContextMeta,
  ) {
    const updated = await this.userRepository.updateNotificationPreferences(userId, input);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    const dto = mapUserToPublicDto(updated);
    await sessionRepository.recordAuditEvent({
      eventType: 'profile_update',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: 'Updated notification preferences',
    });

    return { notificationPreferences: dto.notificationPreferences, user: dto };
  }

  public async getSecurityOverview(userId: string, currentSessionId: string) {
    const [user, sessions, auditDocs] = await Promise.all([
      this.getProfile(userId),
      this.listSessions(userId, currentSessionId),
      this.userRepository.listRecentSecurityActivity(userId, 15),
    ]);

    const recentActivity: readonly SecurityActivityItemDto[] = auditDocs.map((entry) => ({
      id: entry._id.toString(),
      eventType: entry.eventType,
      outcome: entry.outcome,
      reason: entry.reason || entry.action || '',
      ipAddress: entry.ipAddress,
      createdAt: entry.createdAt.toISOString(),
    }));

    return {
      emailVerified: user.emailVerified,
      mobileVerified: user.mobileVerified,
      lastLoginAt: user.lastLoginAt,
      passwordChangedAt: user.passwordChangedAt,
      sessions,
      recentActivity,
    };
  }

  public async listSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<readonly UserSessionDto[]> {
    const sessions = await this.userRepository.listActiveSessions(userId);
    return sessions.map((session) => ({
      id: session._id.toString(),
      tokenFamilyId: session.tokenFamilyId,
      deviceLabel: session.deviceInfo.deviceLabel,
      userAgent: session.deviceInfo.userAgent,
      ipAddress: session.deviceInfo.ipAddress,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastUsedAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      isCurrent: session._id.toString() === currentSessionId,
    }));
  }

  public async revokeSession(
    userId: string,
    sessionId: string,
    meta: RequestContextMeta,
  ): Promise<void> {
    if (!mongoose.isValidObjectId(sessionId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid session ID format');
    }

    const revoked = await this.userRepository.revokeSessionByIdForCustomer(
      sessionId,
      userId,
      'user_revoked',
    );
    if (!revoked) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Active session not found');
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'session_revoked',
      customerId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: `Revoked session ${sessionId}`,
    });
  }

  public async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
    meta: RequestContextMeta,
  ): Promise<void> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    await sessionRepository.revokeAllCustomerSessions(userId, 'revoke_others', currentSessionId);

    await sessionRepository.recordAuditEvent({
      eventType: 'other_sessions_revoked',
      customerId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason: 'Customer signed out all other active devices',
    });
  }
}

export const userService = new UserService();
