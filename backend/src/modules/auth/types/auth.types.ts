import type { UserRole } from '../../users/types/user.types';

export interface AccessTokenPayload {
  readonly sub: string;
  readonly jti: string;
  readonly sid: string;
  readonly role: UserRole;
  readonly roles: readonly UserRole[];
  readonly av: number;
  readonly ev: boolean;
  readonly iss: string;
  readonly aud: string;
  readonly iat: number;
  readonly exp: number;
}

export interface RegisterInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly password: string;
  readonly confirmPassword: string;
  readonly acceptedTerms: boolean;
}

export interface LoginInput {
  readonly identifier: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

export interface VerifyEmailInput {
  readonly token: string;
}

export interface ResendVerificationInput {
  readonly email: string;
}

export interface ForgotPasswordInput {
  readonly email: string;
}

export interface ResetPasswordInput {
  readonly token: string;
  readonly newPassword: string;
  readonly confirmNewPassword: string;
}

export interface ChangePasswordInput {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmNewPassword: string;
}

export interface RequestContextMeta {
  readonly ipAddress: string;
  readonly userAgent: string;
  readonly deviceLabel: string;
}
