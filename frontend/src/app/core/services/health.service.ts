import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import type { ApiSuccessResponse } from '../models/api-response.model';
import type { HealthCheckData } from '../models/health.model';

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);

  public getHealthStatus(): Observable<HealthCheckData> {
    return this.http
      .get<ApiSuccessResponse<HealthCheckData>>(`${this.apiConfig.baseUrl}/health`)
      .pipe(map((response) => response.data));
  }
}
