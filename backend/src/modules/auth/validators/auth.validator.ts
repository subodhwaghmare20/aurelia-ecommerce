import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { ApiErrorDetail } from '../../../types/api-response.types';
import { ApiError } from '../../../utils/api-error.util';
import { isValidMobileNumber, normalizeMobileNumber } from '../../users/validators/user.validator';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from '../types/auth.types';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function assertPlainObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Request body must be a JSON object');
  }
  return value as Record<string, unknown>;
}

function readString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  return typeof val === 'string' ? val : '';
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_REGEX.test(email);
}

export function validatePasswordStrength(password: string, field = 'password'): ApiErrorDetail[] {
  const errors: ApiErrorDetail[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push({
      field,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    });
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push({
      field,
      message: `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters`,
    });
  }
  if (!/[A-Z]/.test(password)) {
    errors.push({ field, message: 'Password must include at least one uppercase letter' });
  }
  if (!/[a-z]/.test(password)) {
    errors.push({ field, message: 'Password must include at least one lowercase letter' });
  }
  if (!/\d/.test(password)) {
    errors.push({ field, message: 'Password must include at least one digit' });
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push({ field, message: 'Password must include at least one special character' });
  }
  return errors;
}

export function parseRegisterBody(body: unknown): RegisterInput {
  const obj = assertPlainObject(body);
  const errors: ApiErrorDetail[] = [];

  if (
    'role' in obj ||
    'roles' in obj ||
    'permissions' in obj ||
    'authorizationVersion' in obj ||
    'accountStatus' in obj ||
    'emailVerified' in obj
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      'Privileged account fields cannot be set during registration',
    );
  }

  const firstName = readString(obj, 'firstName').trim();
  const lastName = readString(obj, 'lastName').trim();
  const email = normalizeEmail(readString(obj, 'email'));
  const rawMobile = readString(obj, 'mobileNumber');
  const password = readString(obj, 'password');
  const confirmPassword = readString(obj, 'confirmPassword');
  const acceptedTerms = obj['acceptedTerms'] === true;

  if (firstName.length < 2 || firstName.length > 80) {
    errors.push({ field: 'firstName', message: 'First name must be 2 to 80 characters' });
  }
  if (lastName.length < 2 || lastName.length > 80) {
    errors.push({ field: 'lastName', message: 'Last name must be 2 to 80 characters' });
  }
  if (!isValidEmail(email)) {
    errors.push({ field: 'email', message: 'Enter a valid email address' });
  }
  if (!isValidMobileNumber(rawMobile)) {
    errors.push({ field: 'mobileNumber', message: 'Enter a valid mobile number (8-15 digits)' });
  }

  errors.push(...validatePasswordStrength(password, 'password'));

  if (password !== confirmPassword) {
    errors.push({ field: 'confirmPassword', message: 'Passwords do not match' });
  }
  if (!acceptedTerms) {
    errors.push({
      field: 'acceptedTerms',
      message: 'You must accept the terms and conditions',
    });
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Registration validation failed', errors);
  }

  return {
    firstName,
    lastName,
    email,
    mobileNumber: normalizeMobileNumber(rawMobile),
    password,
    confirmPassword,
    acceptedTerms,
  };
}

export function parseLoginBody(body: unknown): LoginInput {
  const obj = assertPlainObject(body);
  const rawIdentifier = readString(obj, 'identifier').trim();
  const password = readString(obj, 'password');
  const rememberMe = obj['rememberMe'] === true;

  const errors: ApiErrorDetail[] = [];
  if (!rawIdentifier || rawIdentifier.length > 254) {
    errors.push({ field: 'identifier', message: 'Email or mobile number is required' });
  }
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    errors.push({ field: 'password', message: 'Password is required' });
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Validation failed', errors);
  }

  const identifier = rawIdentifier.includes('@')
    ? normalizeEmail(rawIdentifier)
    : normalizeMobileNumber(rawIdentifier);

  return { identifier, password, rememberMe };
}

export function parseVerifyEmailBody(body: unknown): VerifyEmailInput {
  const obj = assertPlainObject(body);
  const token = readString(obj, 'token').trim();
  if (!token || token.length < 16 || token.length > 256) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Invalid verification token format', [
      { field: 'token', message: 'A valid verification token is required' },
    ]);
  }
  return { token };
}

export function parseEmailOnlyBody(body: unknown): ResendVerificationInput & ForgotPasswordInput {
  const obj = assertPlainObject(body);
  const email = normalizeEmail(readString(obj, 'email'));
  if (!isValidEmail(email)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Enter a valid email address', [
      { field: 'email', message: 'Valid email is required' },
    ]);
  }
  return { email };
}

export function parseResetPasswordBody(body: unknown): ResetPasswordInput {
  const obj = assertPlainObject(body);
  const token = readString(obj, 'token').trim();
  const newPassword = readString(obj, 'newPassword');
  const confirmNewPassword = readString(obj, 'confirmNewPassword');

  const errors: ApiErrorDetail[] = [];
  if (!token || token.length < 16 || token.length > 256) {
    errors.push({ field: 'token', message: 'A valid reset token is required' });
  }
  errors.push(...validatePasswordStrength(newPassword, 'newPassword'));
  if (newPassword !== confirmNewPassword) {
    errors.push({ field: 'confirmNewPassword', message: 'Passwords do not match' });
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Password reset validation failed', errors);
  }

  return { token, newPassword, confirmNewPassword };
}

export function parseChangePasswordBody(body: unknown): ChangePasswordInput {
  const obj = assertPlainObject(body);
  const currentPassword = readString(obj, 'currentPassword');
  const newPassword = readString(obj, 'newPassword');
  const confirmNewPassword = readString(obj, 'confirmNewPassword');

  const errors: ApiErrorDetail[] = [];
  if (!currentPassword || currentPassword.length > MAX_PASSWORD_LENGTH) {
    errors.push({ field: 'currentPassword', message: 'Current password is required' });
  }
  errors.push(...validatePasswordStrength(newPassword, 'newPassword'));
  if (newPassword !== confirmNewPassword) {
    errors.push({ field: 'confirmNewPassword', message: 'Passwords do not match' });
  }

  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Change password validation failed', errors);
  }

  return { currentPassword, newPassword, confirmNewPassword };
}
