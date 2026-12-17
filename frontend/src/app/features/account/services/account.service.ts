import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { ChangePasswordRequest } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import type { ProfileOverviewResponse, SecurityOverviewResponse } from '../models/account.models';

@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);

  private readonly usersBaseUrl = `${this.apiConfig.baseUrl}/users`;

  public getAccountOverview(): Observable<ProfileOverviewResponse> {
    return this.http
      .get<ApiSuccessResponse<ProfileOverviewResponse>>(`${this.usersBaseUrl}/me`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((data) => {
          this.authService.setAuthenticatedUser(data.user);
        }),
      );
  }

  public getSecurityOverview(): Observable<SecurityOverviewResponse> {
    return this.http
      .get<ApiSuccessResponse<SecurityOverviewResponse>>(`${this.usersBaseUrl}/me/security`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public changePassword(
    payload: ChangePasswordRequest,
  ): Observable<ApiSuccessResponse<{ changed: boolean }>> {
    return this.http.patch<ApiSuccessResponse<{ changed: boolean }>>(
      `${this.usersBaseUrl}/me/change-password`,
      payload,
      { withCredentials: true },
    );
  }

  public revokeSession(sessionId: string): Observable<void> {
    return this.authService.revokeSession(sessionId);
  }

  public revokeOtherSessions(): Observable<void> {
    return this.http
      .post<ApiSuccessResponse<{ revokedOthers: boolean }>>(
        `${this.usersBaseUrl}/me/sessions/revoke-others`,
        {},
        { withCredentials: true },
      )
      .pipe(map(() => undefined));
  }

  public exportPrivacyData(): Observable<Record<string, unknown>> {
    return this.http
      .get<ApiSuccessResponse<Record<string, unknown>>>(`${this.usersBaseUrl}/me/privacy/export`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public anonymizeAccount(
    currentPassword: string,
    reason: string,
  ): Observable<{ readonly deactivated: boolean; readonly retainedRecordsNotice: string }> {
    return this.http
      .post<
        ApiSuccessResponse<{
          readonly deactivated: boolean;
          readonly retainedRecordsNotice: string;
        }>
      >(
        `${this.usersBaseUrl}/me/privacy/deactivate`,
        { currentPassword, reason },
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap(() => {
          this.authService.clearClientAuthState();
        }),
      );
  }

  public logoutCurrentSession(): Observable<void> {
    return this.authService.logout(true);
  }

  public logoutAllSessions(): Observable<void> {
    return this.http
      .post<ApiSuccessResponse<{ loggedOutAll: boolean }>>(
        `${this.usersBaseUrl}/me/logout-all`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map(() => undefined),
        tap(() => {
          this.authService.clearClientAuthState();
        }),
      );
  }
}
