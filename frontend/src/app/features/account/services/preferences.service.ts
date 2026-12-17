import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type {
  AccountPreferences,
  NotificationPreferences,
  PublicUser,
} from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import type {
  NotificationPreferencesUpdatePayload,
  PreferencesDataResponse,
  PreferencesUpdatePayload,
} from '../models/account.models';

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);

  private readonly usersBaseUrl = `${this.apiConfig.baseUrl}/users`;

  public getPreferences(): Observable<PreferencesDataResponse> {
    return this.http
      .get<ApiSuccessResponse<PreferencesDataResponse>>(`${this.usersBaseUrl}/me/preferences`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public updatePreferences(
    payload: PreferencesUpdatePayload,
  ): Observable<ApiSuccessResponse<{ preferences: AccountPreferences; user: PublicUser }>> {
    return this.http
      .patch<ApiSuccessResponse<{ preferences: AccountPreferences; user: PublicUser }>>(
        `${this.usersBaseUrl}/me/preferences`,
        payload,
        { withCredentials: true },
      )
      .pipe(tap((res) => this.authService.setAuthenticatedUser(res.data.user)));
  }

  public getNotificationPreferences(): Observable<NotificationPreferences> {
    return this.http
      .get<ApiSuccessResponse<{ notificationPreferences: NotificationPreferences }>>(
        `${this.usersBaseUrl}/me/notifications/preferences`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.notificationPreferences));
  }

  public updateNotificationPreferences(
    payload: NotificationPreferencesUpdatePayload,
  ): Observable<
    ApiSuccessResponse<{ notificationPreferences: NotificationPreferences; user: PublicUser }>
  > {
    return this.http
      .patch<
        ApiSuccessResponse<{ notificationPreferences: NotificationPreferences; user: PublicUser }>
      >(`${this.usersBaseUrl}/me/notifications/preferences`, payload, { withCredentials: true })
      .pipe(tap((res) => this.authService.setAuthenticatedUser(res.data.user)));
  }
}
