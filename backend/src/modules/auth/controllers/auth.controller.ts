import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { AuthService } from '../services/auth.service';
import { tokenService } from '../services/token.service';
import {
  AUTH_COOKIE_NAMES,
  clearAuthCookies,
  extractRequestMeta,
  setAuthCookies,
  setCsrfCookie,
} from '../utils/cookie.util';
import {
  parseChangePasswordBody,
  parseEmailOnlyBody,
  parseLoginBody,
  parseRegisterBody,
  parseResetPasswordBody,
  parseVerifyEmailBody,
} from '../validators/auth.validator';

export class AuthController {
  constructor(private readonly authService: AuthService = new AuthService()) {}

  public issueCsrf = (req: Request, res: Response): void => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const existing = cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN];
    const csrfToken =
      typeof existing === 'string' && tokenService.isValidSignedCsrfToken(existing)
        ? existing
        : tokenService.generateCsrfToken();

    setCsrfCookie(res, csrfToken);
    sendSuccessResponse(res, { csrfToken }, 'CSRF token issued');
  };

  public register = async (req: Request, res: Response): Promise<void> => {
    const input = parseRegisterBody(req.body);
    const meta = extractRequestMeta(req);
    const result = await this.authService.register(input, meta);
    const csrfToken = tokenService.generateCsrfToken();
    setCsrfCookie(res, csrfToken);

    const message = result.verificationEmailSent
      ? 'Account created. A verification email has been sent to your email address.'
      : 'Account created, but the verification email could not be confirmed by the provider. Please request a resend from the verification page.';

    sendSuccessResponse(
      res,
      {
        user: result.user,
        verificationEmailSent: result.verificationEmailSent,
        csrfToken,
      },
      message,
      HTTP_STATUS.CREATED,
    );
  };

  public verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const input = parseVerifyEmailBody(req.body);
    const meta = extractRequestMeta(req);
    const result = await this.authService.verifyEmail(input, meta);

    sendSuccessResponse(res, { user: result.user }, 'Email address verified successfully');
  };

  public resendVerification = async (req: Request, res: Response): Promise<void> => {
    const input = parseEmailOnlyBody(req.body);
    const meta = extractRequestMeta(req);
    await this.authService.resendVerification(input, meta);

    sendSuccessResponse(
      res,
      { accepted: true },
      'If an eligible account requires verification, a new verification email has been sent.',
    );
  };

  public login = async (req: Request, res: Response): Promise<void> => {
    const input = parseLoginBody(req.body);
    const meta = extractRequestMeta(req);
    const session = await this.authService.login(input, meta);

    setAuthCookies(res, {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      refreshMaxAgeMs: session.refreshMaxAgeMs,
      csrfToken: session.csrfToken,
    });

    sendSuccessResponse(
      res,
      {
        user: session.user,
        requiresEmailVerification: session.requiresEmailVerification,
        csrfToken: session.csrfToken,
      },
      'Signed in successfully',
    );
  };

  public refresh = async (req: Request, res: Response): Promise<void> => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const rawCookie = cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN];
    const rawRefreshToken = typeof rawCookie === 'string' ? rawCookie : undefined;

    const meta = extractRequestMeta(req);
    const session = await this.authService.refreshSession(rawRefreshToken, meta);

    setAuthCookies(res, {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      refreshMaxAgeMs: session.refreshMaxAgeMs,
      csrfToken: session.csrfToken,
    });

    sendSuccessResponse(
      res,
      {
        user: session.user,
        requiresEmailVerification: session.requiresEmailVerification,
        csrfToken: session.csrfToken,
      },
      'Session refreshed successfully',
    );
  };

  public logout = async (req: Request, res: Response): Promise<void> => {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const rawCookie = cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN];
    const rawRefreshToken = typeof rawCookie === 'string' ? rawCookie : undefined;
    const meta = extractRequestMeta(req);

    await this.authService.logout(rawRefreshToken, meta);
    clearAuthCookies(res);

    sendSuccessResponse(res, { loggedOut: true }, 'Signed out successfully');
  };

  public logoutAll = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const meta = extractRequestMeta(req);

    await this.authService.logoutAll(userId, meta);
    clearAuthCookies(res);

    sendSuccessResponse(res, { loggedOutAll: true }, 'Signed out from all active sessions');
  };

  public forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const input = parseEmailOnlyBody(req.body);
    const meta = extractRequestMeta(req);
    await this.authService.forgotPassword(input, meta);

    sendSuccessResponse(
      res,
      { requested: true },
      'If an account exists for that email address, a password reset link has been sent.',
    );
  };

  public resetPassword = async (req: Request, res: Response): Promise<void> => {
    const input = parseResetPasswordBody(req.body);
    const meta = extractRequestMeta(req);
    await this.authService.resetPassword(input, meta);
    clearAuthCookies(res);

    sendSuccessResponse(
      res,
      { reset: true },
      'Password reset successfully. Please sign in with your new password.',
    );
  };

  public changePassword = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const sessionId = authReq.auth?.sessionId ?? '';
    const input = parseChangePasswordBody(req.body);
    const meta = extractRequestMeta(req);

    await this.authService.changePassword(userId, sessionId, input, meta);

    sendSuccessResponse(
      res,
      { changed: true },
      'Password changed successfully. Other active sessions have been signed out.',
    );
  };
}
