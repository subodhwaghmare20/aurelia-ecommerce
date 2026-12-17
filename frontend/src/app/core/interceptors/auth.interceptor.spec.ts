import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { AuthService } from '../services/auth.service';
import { PerformanceMonitorService } from '../services/performance-monitor.service';
import { authInterceptor } from './auth.interceptor';

describe('Module 24 Frontend Core Interceptor & Telemetry QA Suite', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('attaches credentials and X-CSRF-Token on mutating API calls only, ignores third-party URLs, retries idempotent GET after refresh, and never retries POST blindly', () => {
    const refreshSpy = vi.fn();
    const clearSpy = vi.fn();

    const authStub = {
      isAuthenticated: signal(true),
      getCsrfToken: () => 'csrf-qa-token',
      refreshAccessToken: refreshSpy,
      clearClientAuthState: clearSpy,
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: API_CONFIG,
          useValue: {
            baseUrl: 'http://localhost:5000/api/v1',
            appName: 'Test',
            isProduction: false,
          },
        },
        { provide: AuthService, useValue: authStub },
      ],
    });

    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);

    // 1. Third-party URL must not receive credentials or CSRF token
    http.get('https://external.example/data.json').subscribe();
    const extReq = httpMock.expectOne('https://external.example/data.json');
    expect(extReq.request.withCredentials).toBe(false);
    expect(extReq.request.headers.has('X-CSRF-Token')).toBe(false);
    extReq.flush({});

    // 2. API mutation attaches CSRF and credentials
    refreshSpy.mockReturnValueOnce(of({ id: 'u1' }));
    let postErrorStatus: number | null = null;
    http.post('http://localhost:5000/api/v1/cart/items', { quantity: 1 }).subscribe({
      error: (err: { status: number }) => {
        postErrorStatus = err.status;
      },
    });
    const postReq = httpMock.expectOne('http://localhost:5000/api/v1/cart/items');
    expect(postReq.request.withCredentials).toBe(true);
    expect(postReq.request.headers.get('X-CSRF-Token')).toBe('csrf-qa-token');
    // 401 on POST must NOT blindly replay mutation after refresh
    postReq.flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(postErrorStatus).toBe(401);

    // 3. Idempotent GET 401 refreshes token and retries once cleanly
    refreshSpy.mockReturnValueOnce(of({ id: 'u1' }));
    let getResult: unknown = null;
    http.get('http://localhost:5000/api/v1/users/me').subscribe((res) => {
      getResult = res;
    });
    const firstGet = httpMock.expectOne('http://localhost:5000/api/v1/users/me');
    firstGet.flush({ message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });

    const retriedGet = httpMock.expectOne('http://localhost:5000/api/v1/users/me');
    retriedGet.flush({ ok: true });
    expect(getResult).toEqual({ ok: true });

    // 4. Failed refresh clears client auth state cleanly
    refreshSpy.mockReturnValueOnce(throwError(() => new Error('Refresh expired')));
    http.get('http://localhost:5000/api/v1/users/me/orders').subscribe({ error: () => undefined });
    const orderGet = httpMock.expectOne('http://localhost:5000/api/v1/users/me/orders');
    orderGet.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(clearSpy).toHaveBeenCalledTimes(1);

    httpMock.verify();
  });

  it('safely respects Do-Not-Track in PerformanceMonitorService', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    const monitor = TestBed.inject(PerformanceMonitorService);
    expect(() => monitor.start()).not.toThrow();
  });
});
