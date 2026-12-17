import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { AuthService } from '../../auth/services/auth.service';
import {
  clearAuthCookies,
  extractRequestMeta,
  setAccessTokenCookie,
} from '../../auth/utils/cookie.util';
import { parseChangePasswordBody } from '../../auth/validators/auth.validator';
import { UserService } from '../services/user.service';
import {
  validateNotificationPreferencesUpdate,
  validatePreferencesUpdate,
  validateProfileUpdate,
} from '../validators/user.validator';

export class UserController {
  constructor(
    private readonly userService: UserService = new UserService(),
    private readonly authService: AuthService = new AuthService(),
  ) {}

  public getMe = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const data = await this.userService.getProfileWithSummary(userId);
    sendSuccessResponse(res, data, 'Customer profile fetched successfully');
  };

  public updateMe = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const input = validateProfileUpdate(req.body);
    const meta = extractRequestMeta(req);
    const result = await this.userService.updateProfile(userId, input, meta);
    const message = result.emailVerificationDispatched
      ? 'Profile updated. Please verify your new email address via the link sent to your inbox.'
      : 'Customer profile updated successfully';
    sendSuccessResponse(res, result, message);
  };

  public uploadProfileImage = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const uploaded = req.file;
    if (!uploaded) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Please choose an image file to upload');
    }

    const meta = extractRequestMeta(req);
    const user = await this.userService.uploadProfileImage(
      userId,
      {
        originalName: uploaded.originalname,
        mimeType: uploaded.mimetype,
        buffer: uploaded.buffer,
      },
      meta,
    );

    sendSuccessResponse(res, { user }, 'Profile image updated successfully');
  };

  public deleteProfileImage = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const meta = extractRequestMeta(req);
    const user = await this.userService.deleteProfileImage(userId, meta);
    sendSuccessResponse(res, { user }, 'Profile image removed successfully');
  };

  public getPreferences = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const data = await this.userService.getPreferences(userId);
    sendSuccessResponse(res, data, 'Account preferences fetched successfully');
  };

  public updatePreferences = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const input = validatePreferencesUpdate(req.body);
    const meta = extractRequestMeta(req);
    const data = await this.userService.updatePreferences(userId, input, meta);
    sendSuccessResponse(res, data, 'Account preferences updated successfully');
  };

  public getNotificationPreferences = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const data = await this.userService.getNotificationPreferences(userId);
    sendSuccessResponse(res, data, 'Notification preferences fetched successfully');
  };

  public updateNotificationPreferences = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const input = validateNotificationPreferencesUpdate(req.body);
    const meta = extractRequestMeta(req);
    const data = await this.userService.updateNotificationPreferences(userId, input, meta);
    sendSuccessResponse(res, data, 'Notification preferences updated successfully');
  };

  public getSecurityOverview = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const sessionId = authReq.auth?.sessionId ?? '';
    const security = await this.userService.getSecurityOverview(userId, sessionId);
    sendSuccessResponse(res, security, 'Security overview fetched successfully');
  };

  public changePassword = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const sessionId = authReq.auth?.sessionId ?? '';
    const input = parseChangePasswordBody(req.body);
    const meta = extractRequestMeta(req);
    const result = await this.authService.changePassword(userId, sessionId, input, meta);
    setAccessTokenCookie(res, result.accessToken);
    sendSuccessResponse(
      res,
      { changed: true },
      'Password updated and other active sessions signed out',
    );
  };

  public listSessions = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const sessionId = authReq.auth?.sessionId ?? '';
    const sessions = await this.userService.listSessions(userId, sessionId);
    sendSuccessResponse(res, { sessions }, 'Active sessions fetched successfully');
  };

  public revokeSession = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const rawSessionId = req.params['sessionId'];
    const sessionId = typeof rawSessionId === 'string' ? rawSessionId : '';
    const meta = extractRequestMeta(req);
    await this.userService.revokeSession(userId, sessionId, meta);
    sendSuccessResponse(res, { revoked: true }, 'Session revoked successfully');
  };

  public revokeOtherSessions = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const sessionId = authReq.auth?.sessionId ?? '';
    const meta = extractRequestMeta(req);
    await this.userService.revokeOtherSessions(userId, sessionId, meta);
    sendSuccessResponse(
      res,
      { revokedOthers: true },
      'All other active sessions have been signed out',
    );
  };

  public logoutAll = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.auth?.user.id ?? '';
    const meta = extractRequestMeta(req);
    await this.authService.logoutAll(userId, meta);
    clearAuthCookies(res);
    sendSuccessResponse(res, { loggedOutAll: true }, 'Signed out from all active sessions');
  };
}
