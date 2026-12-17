import { permissionService } from '../../../authorization/services/permission.service';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { notificationDispatcherService } from '../../../features/notifications/services/notification-dispatcher.service';
import { securityDetectionService } from '../../../features/security/services/security-detection.service';
import { ApiError } from '../../../utils/api-error.util';
import { extractUserRoles, mapUserToPublicDto } from '../../users/models/user.model';
import { UserRepository } from '../../users/repositories/user.repository';
import type { PublicUserDto } from '../../users/types/user.types';
import { sessionRepository } from '../repositories/session.repository';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  RequestContextMeta,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from '../types/auth.types';
import { emailService, maskEmailForLogs } from './email.service';
import { passwordService } from './password.service';
import { tokenService } from './token.service';

// Constant-time dummy Argon2id hash so unknown-account login still burns equal CPU work
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$YWFhYWFhYWFhYWFhYWFhYQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const MAX_ATTEMPTS_BEFORE_FIRST_LOCK = 5;
const FIRST_LOCK_MS = 15 * 60 * 1000;
const SECOND_LOCK_MS = 30 * 60 * 1000;

export interface AuthSessionResult {
  readonly user: PublicUserDto;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly refreshMaxAgeMs: number;
  readonly csrfToken: string;
  readonly requiresEmailVerification: boolean;
}

export class AuthService {
  constructor(private readonly userRepository: UserRepository = new UserRepository()) {}

  public async register(
    input: RegisterInput,
    meta: RequestContextMeta,
  ): Promise<{
    readonly user: PublicUserDto;
    readonly verificationEmailSent: boolean;
  }> {
    const existing = await this.userRepository.findExistingByEmailOrMobile(
      input.email,
      input.mobileNumber,
    );

    if (existing) {
      await sessionRepository.recordAuditEvent({
        eventType: 'register',
        maskedIdentifier: maskEmailForLogs(input.email),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'failure',
        reason: 'Duplicate registration attempt',
      });
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        'An account with this email or mobile number already exists.',
      );
    }

    const passwordHash = await passwordService.hashPassword(input.password);
    const rawVerificationToken = tokenService.generateOpaqueToken();
    const verificationTokenHash = tokenService.hashOpaqueToken(rawVerificationToken);
    const verificationExpiresAt = new Date(Date.now() + envConfig.emailVerificationExpiryMs);

    const createdUser = await this.userRepository.createCustomer({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      mobileNumber: input.mobileNumber,
      passwordHash,
      emailVerificationTokenHash: verificationTokenHash,
      emailVerificationExpiresAt: verificationExpiresAt,
    });

    const emailResult = await emailService.sendVerificationEmail(
      createdUser.email,
      createdUser.firstName,
      rawVerificationToken,
    );

    await sessionRepository.recordAuditEvent({
      eventType: 'register',
      customerId: createdUser._id,
      maskedIdentifier: maskEmailForLogs(createdUser.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    return {
      user: mapUserToPublicDto(createdUser),
      verificationEmailSent: emailResult.delivered,
    };
  }

  public async verifyEmail(
    input: VerifyEmailInput,
    meta: RequestContextMeta,
  ): Promise<{ readonly user: PublicUserDto }> {
    const tokenHash = tokenService.hashOpaqueToken(input.token);
    const user = await this.userRepository.findByVerificationTokenHash(tokenHash);

    if (
      !user ||
      user.emailVerificationUsedAt !== null ||
      !user.emailVerificationExpiresAt ||
      user.emailVerificationExpiresAt.getTime() <= Date.now()
    ) {
      await sessionRepository.recordAuditEvent({
        eventType: 'email_verify',
        customerId: user?._id ?? null,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'failure',
        reason: 'Invalid, expired, or reused verification token',
      });
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Verification token is invalid or has expired');
    }

    const updated = await this.userRepository.markEmailVerified(user._id);
    if (!updated) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Customer account not found');
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'email_verify',
      customerId: updated._id,
      maskedIdentifier: maskEmailForLogs(updated.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: 'user.email_verified',
      userId: updated._id.toString(),
      aggregateType: 'user',
      aggregateId: updated._id.toString(),
      idempotencyKey: `user.email_verified:${updated._id.toString()}`,
      vars: { firstName: updated.firstName },
      actionUrl: '/account',
    });

    return { user: mapUserToPublicDto(updated) };
  }

  public async resendVerification(
    input: ResendVerificationInput,
    meta: RequestContextMeta,
  ): Promise<{ readonly verificationEmailSent: boolean }> {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user || user.emailVerified || user.accountStatus !== 'active') {
      await sessionRepository.recordAuditEvent({
        eventType: 'email_verify_resend',
        customerId: user?._id ?? null,
        maskedIdentifier: maskEmailForLogs(input.email),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'success',
        reason: 'Suppressed resend for non-eligible or unknown account',
      });
      return { verificationEmailSent: false };
    }

    const rawToken = tokenService.generateOpaqueToken();
    const tokenHash = tokenService.hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + envConfig.emailVerificationExpiryMs);

    await this.userRepository.setEmailVerificationToken(user._id, tokenHash, expiresAt);

    const delivery = await emailService.sendVerificationEmail(user.email, user.firstName, rawToken);
    if (!delivery.delivered) {
      throw new ApiError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'Unable to deliver verification email through the email provider right now.',
      );
    }

    await sessionRepository.recordAuditEvent({
      eventType: 'email_verify_resend',
      customerId: user._id,
      maskedIdentifier: maskEmailForLogs(user.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    return { verificationEmailSent: true };
  }

  public async login(input: LoginInput, meta: RequestContextMeta): Promise<AuthSessionResult> {
    const user = await this.userRepository.findByIdentifierForLogin(input.identifier);
    const maskedId = maskEmailForLogs(input.identifier);

    if (!user) {
      await passwordService.verifyPassword(DUMMY_ARGON2_HASH, input.password);
      await sessionRepository.recordAuditEvent({
        eventType: 'login_failed',
        maskedIdentifier: maskedId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'failure',
        reason: 'Account not found',
      });
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid email/mobile number or password');
    }

    if (user.accountStatus !== 'active') {
      await sessionRepository.recordAuditEvent({
        eventType: 'login_failed',
        customerId: user._id,
        maskedIdentifier: maskedId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'blocked',
        reason: `Account status is ${user.accountStatus}`,
      });
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'This account is currently disabled or suspended. Please contact customer support.',
      );
    }

    if (user.lockoutUntil && user.lockoutUntil.getTime() > Date.now()) {
      await sessionRepository.recordAuditEvent({
        eventType: 'login_locked',
        customerId: user._id,
        maskedIdentifier: maskedId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'blocked',
        reason: 'Temporary lockout active',
      });
      throw new ApiError(
        HTTP_STATUS.TOO_MANY_REQUESTS,
        'Too many unsuccessful sign-in attempts. Please wait a few minutes or reset your password.',
      );
    }

    const passwordValid = await passwordService.verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
      let nextLockout: Date | null = null;
      let nextLockCount = user.lockoutCount ?? 0;

      if (nextAttempts >= MAX_ATTEMPTS_BEFORE_FIRST_LOCK) {
        nextLockCount += 1;
        const lockDuration = nextLockCount >= 2 ? SECOND_LOCK_MS : FIRST_LOCK_MS;
        nextLockout = new Date(Date.now() + lockDuration);
      }

      await this.userRepository.recordFailedLogin(
        user._id,
        nextAttempts,
        nextLockout,
        nextLockCount,
      );

      await sessionRepository.recordAuditEvent({
        eventType: nextLockout ? 'login_locked' : 'login_failed',
        customerId: user._id,
        maskedIdentifier: maskedId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: nextLockout ? 'blocked' : 'failure',
        reason: `Invalid password (attempt ${nextAttempts})`,
      });
      void securityDetectionService.evaluateLoginFailureSignal({
        userId: user._id.toString(),
        maskedIdentifier: maskedId,
        ipAddress: meta.ipAddress,
      });

      if (nextLockout) {
        throw new ApiError(
          HTTP_STATUS.TOO_MANY_REQUESTS,
          'Too many unsuccessful sign-in attempts. Your sign-in has been temporarily paused.',
        );
      }

      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid email/mobile number or password');
    }

    const loggedInUser = (await this.userRepository.recordSuccessfulLogin(user._id)) ?? user;
    const rawRefreshToken = tokenService.generateOpaqueToken();
    const refreshTokenHash = tokenService.hashOpaqueToken(rawRefreshToken);
    const tokenFamilyId = tokenService.generateFamilyId();
    const refreshMaxAgeMs = input.rememberMe
      ? envConfig.jwtRememberMeExpiryMs
      : envConfig.jwtRefreshExpiryMs;

    const session = await sessionRepository.createSession({
      customerId: loggedInUser._id,
      refreshTokenHash,
      tokenFamilyId,
      rememberMe: input.rememberMe,
      expiresAt: new Date(Date.now() + refreshMaxAgeMs),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      deviceLabel: meta.deviceLabel,
    });

    const loginRoles = extractUserRoles(loggedInUser);
    const accessToken = tokenService.signAccessToken({
      userId: loggedInUser._id.toString(),
      sessionId: session._id.toString(),
      role: permissionService.resolvePrimaryRole(loginRoles),
      roles: loginRoles,
      authorizationVersion: loggedInUser.authorizationVersion ?? 1,
      emailVerified: Boolean(loggedInUser.emailVerified),
    });

    const csrfToken = tokenService.generateCsrfToken();

    await sessionRepository.recordAuditEvent({
      eventType: 'login_success',
      customerId: loggedInUser._id,
      maskedIdentifier: maskedId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    return {
      user: mapUserToPublicDto(loggedInUser),
      accessToken,
      refreshToken: rawRefreshToken,
      refreshMaxAgeMs,
      csrfToken,
      requiresEmailVerification: !loggedInUser.emailVerified,
    };
  }

  public async refreshSession(
    rawRefreshToken: string | undefined,
    meta: RequestContextMeta,
  ): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Refresh session cookie is missing');
    }

    const tokenHash = tokenService.hashOpaqueToken(rawRefreshToken);
    const existingSession = await sessionRepository.findByTokenHash(tokenHash);

    if (!existingSession) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid refresh session');
    }

    if (existingSession.revokedAt !== null) {
      // Refresh token reuse detection: revoke the entire compromised token family
      await sessionRepository.revokeTokenFamily(existingSession.tokenFamilyId, 'reuse_detected');
      await sessionRepository.recordAuditEvent({
        eventType: 'token_reuse_detected',
        customerId: existingSession.customerId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'blocked',
        reason: `Revoked token family ${existingSession.tokenFamilyId} on token replay`,
      });
      void securityDetectionService.recordRefreshTokenReuseSignal({
        userId: existingSession.customerId.toString(),
        ipAddress: meta.ipAddress,
        tokenFamilyId: existingSession.tokenFamilyId,
      });
      throw new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        'Session security alert: refresh token reuse detected. Please sign in again.',
      );
    }

    if (existingSession.expiresAt.getTime() <= Date.now()) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Refresh session has expired');
    }

    const user = await this.userRepository.findById(existingSession.customerId.toString());
    if (!user || user.accountStatus !== 'active') {
      await sessionRepository.revokeSessionById(existingSession._id, 'user_revoked');
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Account is unavailable or disabled');
    }

    const newRawRefreshToken = tokenService.generateOpaqueToken();
    const newRefreshHash = tokenService.hashOpaqueToken(newRawRefreshToken);
    const refreshMaxAgeMs = existingSession.rememberMe
      ? envConfig.jwtRememberMeExpiryMs
      : envConfig.jwtRefreshExpiryMs;

    const rotatedSession = await sessionRepository.rotateSessionAtomically(existingSession._id, {
      customerId: user._id,
      refreshTokenHash: newRefreshHash,
      tokenFamilyId: existingSession.tokenFamilyId,
      rememberMe: existingSession.rememberMe,
      expiresAt: new Date(Date.now() + refreshMaxAgeMs),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      deviceLabel: meta.deviceLabel,
    });

    if (!rotatedSession) {
      await sessionRepository.revokeTokenFamily(existingSession.tokenFamilyId, 'reuse_detected');
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Refresh session was already rotated');
    }

    const refreshRoles = extractUserRoles(user);
    const accessToken = tokenService.signAccessToken({
      userId: user._id.toString(),
      sessionId: rotatedSession._id.toString(),
      role: permissionService.resolvePrimaryRole(refreshRoles),
      roles: refreshRoles,
      authorizationVersion: user.authorizationVersion ?? 1,
      emailVerified: Boolean(user.emailVerified),
    });

    const csrfToken = tokenService.generateCsrfToken();

    await sessionRepository.recordAuditEvent({
      eventType: 'token_refresh',
      customerId: user._id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    return {
      user: mapUserToPublicDto(user),
      accessToken,
      refreshToken: newRawRefreshToken,
      refreshMaxAgeMs,
      csrfToken,
      requiresEmailVerification: !user.emailVerified,
    };
  }

  public async logout(
    rawRefreshToken: string | undefined,
    meta: RequestContextMeta,
  ): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = tokenService.hashOpaqueToken(rawRefreshToken);
    const session = await sessionRepository.findByTokenHash(tokenHash);
    if (session) {
      await sessionRepository.revokeSessionById(session._id, 'logout');
      await sessionRepository.recordAuditEvent({
        eventType: 'logout',
        customerId: session.customerId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'success',
      });
    }
  }

  public async logoutAll(userId: string, meta: RequestContextMeta): Promise<void> {
    await sessionRepository.revokeAllCustomerSessions(userId, 'logout_all');
    await sessionRepository.recordAuditEvent({
      eventType: 'logout_all',
      customerId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });
  }

  public async forgotPassword(input: ForgotPasswordInput, meta: RequestContextMeta): Promise<void> {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user || user.accountStatus !== 'active') {
      await sessionRepository.recordAuditEvent({
        eventType: 'forgot_password',
        maskedIdentifier: maskEmailForLogs(input.email),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'success',
        reason: 'Generic response for non-active or unknown email',
      });
      return;
    }

    const rawToken = tokenService.generateOpaqueToken();
    const tokenHash = tokenService.hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + envConfig.passwordResetExpiryMs);

    await this.userRepository.setPasswordResetToken(user._id, tokenHash, expiresAt);

    const delivery = await emailService.sendPasswordResetEmail(
      user.email,
      user.firstName,
      rawToken,
    );
    await sessionRepository.recordAuditEvent({
      eventType: 'forgot_password',
      customerId: user._id,
      maskedIdentifier: maskEmailForLogs(user.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: delivery.delivered ? 'success' : 'failure',
      reason: delivery.delivered ? '' : 'Email delivery rejected by provider',
    });
    void securityDetectionService.evaluatePasswordResetAbuse({
      ipAddress: meta.ipAddress,
      maskedIdentifier: maskEmailForLogs(user.email),
    });
  }

  public async resetPassword(input: ResetPasswordInput, meta: RequestContextMeta): Promise<void> {
    const tokenHash = tokenService.hashOpaqueToken(input.token);
    const user = await this.userRepository.findByPasswordResetTokenHash(tokenHash);

    if (
      !user ||
      user.passwordResetUsedAt !== null ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt.getTime() <= Date.now()
    ) {
      await sessionRepository.recordAuditEvent({
        eventType: 'reset_password',
        customerId: user?._id ?? null,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'failure',
        reason: 'Invalid, expired, or reused password reset token',
      });
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Password reset token is invalid or has expired');
    }

    if (user.accountStatus !== 'active') {
      throw new ApiError(HTTP_STATUS.FORBIDDEN, 'Account is currently disabled or suspended');
    }

    const newPasswordHash = await passwordService.hashPassword(input.newPassword);
    await this.userRepository.updatePasswordAfterReset(user._id, newPasswordHash);
    await sessionRepository.revokeAllCustomerSessions(user._id, 'password_reset');

    await emailService.sendPasswordChangedNotification(user.email, user.firstName);

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: 'user.password_changed',
      userId: user._id.toString(),
      aggregateType: 'user',
      aggregateId: user._id.toString(),
      idempotencyKey: `user.password_changed:reset:${user._id.toString()}:${Date.now()}`,
      vars: { firstName: user.firstName },
      actionUrl: '/account/security',
      skipEmail: true,
    });

    await sessionRepository.recordAuditEvent({
      eventType: 'reset_password',
      customerId: user._id,
      maskedIdentifier: maskEmailForLogs(user.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });
  }

  public async changePassword(
    userId: string,
    currentSessionId: string,
    input: ChangePasswordInput,
    meta: RequestContextMeta,
  ): Promise<{ readonly accessToken: string }> {
    const user = await this.userRepository.findByIdWithPassword(userId);
    if (!user || user.accountStatus !== 'active') {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Customer account unavailable');
    }

    const currentValid = await passwordService.verifyPassword(
      user.passwordHash,
      input.currentPassword,
    );
    if (!currentValid) {
      await sessionRepository.recordAuditEvent({
        eventType: 'change_password',
        customerId: user._id,
        maskedIdentifier: maskEmailForLogs(user.email),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        outcome: 'failure',
        reason: 'Incorrect current password',
      });
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Current password is incorrect');
    }

    const sameAsOld = await passwordService.verifyPassword(user.passwordHash, input.newPassword);
    if (sameAsOld) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        'New password must be different from your current password',
      );
    }

    const newHash = await passwordService.hashPassword(input.newPassword);
    await this.userRepository.updatePassword(user._id, newHash);
    await sessionRepository.revokeAllCustomerSessions(
      user._id,
      'password_change',
      currentSessionId,
    );

    await emailService.sendPasswordChangedNotification(user.email, user.firstName);

    void notificationDispatcherService.publishUserNotificationSafely({
      eventKey: 'user.password_changed',
      userId: user._id.toString(),
      aggregateType: 'user',
      aggregateId: user._id.toString(),
      idempotencyKey: `user.password_changed:change:${user._id.toString()}:${Date.now()}`,
      vars: { firstName: user.firstName },
      actionUrl: '/account/security',
      skipEmail: true,
    });

    await sessionRepository.recordAuditEvent({
      eventType: 'change_password',
      customerId: user._id,
      maskedIdentifier: maskEmailForLogs(user.email),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    const roles = extractUserRoles(user);
    const accessToken = tokenService.signAccessToken({
      userId: user._id.toString(),
      sessionId: currentSessionId,
      role: permissionService.resolvePrimaryRole(roles),
      roles,
      authorizationVersion: user.authorizationVersion ?? 1,
      emailVerified: Boolean(user.emailVerified),
    });

    return { accessToken };
  }
}

export const authService = new AuthService();
