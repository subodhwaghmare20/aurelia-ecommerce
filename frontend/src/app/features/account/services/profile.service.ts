import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, tap, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../core/models/api-response.model';
import type { PublicUser } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import type {
  ProfileOverviewResponse,
  ProfileUpdatePayload,
  ProfileUpdateResponse,
} from '../models/account.models';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authService = inject(AuthService);

  private readonly usersBaseUrl = `${this.apiConfig.baseUrl}/users`;

  public getProfile(): Observable<PublicUser> {
    return this.http
      .get<ApiSuccessResponse<ProfileOverviewResponse>>(`${this.usersBaseUrl}/me`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data.user),
        tap((user) => this.authService.setAuthenticatedUser(user)),
      );
  }

  public updateProfile(
    payload: ProfileUpdatePayload,
  ): Observable<ApiSuccessResponse<ProfileUpdateResponse>> {
    return this.http
      .patch<ApiSuccessResponse<ProfileUpdateResponse>>(`${this.usersBaseUrl}/me`, payload, {
        withCredentials: true,
      })
      .pipe(tap((res) => this.authService.setAuthenticatedUser(res.data.user)));
  }

  public uploadProfileImage(file: File): Observable<ApiSuccessResponse<{ user: PublicUser }>> {
    const formData = new FormData();
    formData.append('image', file);

    return this.http
      .post<ApiSuccessResponse<{ user: PublicUser }>>(
        `${this.usersBaseUrl}/me/profile-image`,
        formData,
        { withCredentials: true },
      )
      .pipe(tap((res) => this.authService.setAuthenticatedUser(res.data.user)));
  }

  public deleteProfileImage(): Observable<ApiSuccessResponse<{ user: PublicUser }>> {
    return this.http
      .delete<ApiSuccessResponse<{ user: PublicUser }>>(`${this.usersBaseUrl}/me/profile-image`, {
        withCredentials: true,
      })
      .pipe(tap((res) => this.authService.setAuthenticatedUser(res.data.user)));
  }
}
