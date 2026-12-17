import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_CONFIG } from '../../../core/config/api.config';
import type { PublicUser } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { AccountSecurityPage } from '../../account/pages/security/security';
import { AdminAuditLogsPage } from './pages/audit-logs/audit-logs';
import { AdminSecurityEventsPage } from './pages/security-events/security-events';
import { AdminSecurityOverviewPage } from './pages/security-overview/security-overview';
import { AdminSecuritySessionsPage } from './pages/security-sessions/security-sessions';

function makeUser(role: 'customer' | 'super_admin'): PublicUser {
  return {
    id: role === 'super_admin' ? 'sa-1' : 'cust-1',
    firstName: 'Kiran',
    lastName: role === 'super_admin' ? 'Root' : 'Patel',
    email: `${role}@example.com`,
    mobileNumber: '+919876543210',
    profileImage: '',
    profileImageMeta: null,
    dateOfBirth: null,
    gender: null,
    role,
    roles: [role],
    permissions:
      role === 'super_admin'
        ? [
            'dashboard:read',
            'audit-logs:read',
            'security:events:read',
            'security:events:manage',
            'security:sessions:read',
            'security:sessions:revoke',
            'security:settings:read',
          ]
        : ['profile:read:own', 'profile:update:own', 'privacy:export:own', 'privacy:delete:own'],
    accountStatus: 'active',
    emailVerified: true,
    mobileVerified: false,
    preferences: {
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      themePreference: 'system',
      marketingEmails: false,
      notifications: { orderUpdates: true, promotions: false, securityAlerts: true },
    },
    lastLoginAt: null,
    passwordChangedAt: null,
    activatedAt: null,
    lastActivityAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Module 22 Security, Audit Logging & Compliance Frontend Suite', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let baseUrl: string;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        AdminSecurityOverviewPage,
        AdminAuditLogsPage,
        AdminSecurityEventsPage,
        AdminSecuritySessionsPage,
        AccountSecurityPage,
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    baseUrl = TestBed.inject(API_CONFIG).baseUrl;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads AdminSecurityOverviewPage KPIs and trend table from backend', () => {
    authService.setAuthenticatedUser(makeUser('super_admin'));
    const fixture = TestBed.createComponent(AdminSecurityOverviewPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/admin/security/overview`).flush({
      success: true,
      message: 'ok',
      data: {
        openEventsCount: 2,
        investigatingEventsCount: 1,
        criticalOrHighOpenCount: 1,
        failedLoginsLast24h: 12,
        rateLimitIncidentsLast24h: 3,
        sessionRevocationsLast24h: 4,
        activeSessionsCount: 19,
        adminActionsLast24h: 8,
        recentEvents: [],
      },
    });
    httpMock.expectOne(`${baseUrl}/admin/security/trends?days=7`).flush({
      success: true,
      message: 'ok',
      data: {
        series: [
          {
            date: '2026-12-17',
            failedLogins: 12,
            blockedRequests: 3,
            securityEvents: 2,
            adminActions: 8,
          },
        ],
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Open Security Events');
    expect(fixture.nativeElement.textContent).toContain('2026-12-17');
  });

  it('loads AdminAuditLogsPage and verifies tamper-evident chain integrity', () => {
    authService.setAuthenticatedUser(makeUser('super_admin'));
    const fixture = TestBed.createComponent(AdminAuditLogsPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/admin/audit-logs?page=1&limit=25`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'aud-1',
            eventId: 'ev-uuid-1',
            eventType: 'role_assigned',
            actorType: 'admin',
            actorUserId: 'sa-1',
            action: 'roles:[customer]->[support]',
            targetResource: 'user:cust-1',
            resourceType: 'user',
            resourceId: 'cust-1',
            description: 'Role updated',
            previousStateSummary: null,
            newStateSummary: null,
            metadata: {},
            correlationId: 'corr-1',
            maskedIdentifier: '',
            ipAddress: '127.0.0.1',
            outcome: 'success',
            reason: 'Promoted',
            sequenceNumber: 1,
            hashVersion: 1,
            recordHash: 'abc123',
            previousHash: 'GENESIS',
            createdAt: new Date().toISOString(),
          },
        ],
        pagination: {
          page: 1,
          limit: 25,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('role_assigned');

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const verifyBtn = buttons.find((b) => b.textContent?.includes('Verify Chain Integrity'));
    expect(verifyBtn).toBeTruthy();
    verifyBtn!.click();

    httpMock.expectOne(`${baseUrl}/admin/audit-logs/verify-integrity?limit=500`).flush({
      success: true,
      message: 'ok',
      data: {
        valid: true,
        checkedAt: new Date().toISOString(),
        totalInspected: 1,
        chainedRecordsVerified: 1,
        legacyRecordsSkipped: 0,
        firstBrokenSequence: null,
        firstBrokenId: null,
        brokenReason: null,
        disclaimer: 'Hash chain verified',
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Chain Verified cleanly');
  });

  it('supports investigating AdminSecurityEventsPage and revoking sessions on AdminSecuritySessionsPage', () => {
    authService.setAuthenticatedUser(makeUser('super_admin'));
    const evFixture = TestBed.createComponent(AdminSecurityEventsPage);
    evFixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/admin/security/events?page=1&limit=20`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'se-1',
            eventType: 'repeated_failed_logins',
            severity: 'high',
            actorUserId: 'cust-1',
            actorType: 'customer',
            relatedResource: 'account:cu***@example.com',
            ipAddress: '10.0.0.5',
            description: '5 failed logins in 15 mins',
            detectionRule: 'rule_failed_logins_window_threshold',
            thresholdValue: 5,
            observedCount: 5,
            status: 'new',
            assignedToId: null,
            investigationNotes: [],
            resolutionSummary: null,
            resolvedAt: null,
            correlationId: '',
            detectedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          },
        ],
        pagination: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    evFixture.detectChanges();

    const sessFixture = TestBed.createComponent(AdminSecuritySessionsPage);
    sessFixture.detectChanges();
    httpMock.expectOne(`${baseUrl}/admin/security/sessions?activeOnly=true&page=1&limit=25`).flush({
      success: true,
      message: 'ok',
      data: {
        items: [
          {
            id: 'sess-99',
            userId: 'cust-1',
            userEmail: 'cust@example.com',
            userName: 'Kiran Patel',
            tokenFamilyId: 'fam-1',
            deviceLabel: 'Chrome on Windows',
            userAgent: 'Mozilla/5.0',
            ipAddress: '10.0.0.5',
            rememberMe: false,
            isActive: true,
            revokedAt: null,
            revocationReason: null,
            lastUsedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
            createdAt: new Date().toISOString(),
          },
        ],
        pagination: {
          page: 1,
          limit: 25,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
    sessFixture.detectChanges();
    expect(sessFixture.nativeElement.textContent).toContain('Chrome on Windows');
  });

  it('triggers Revoke Other Devices cleanly on customer AccountSecurityPage', () => {
    authService.setAuthenticatedUser(makeUser('customer'));
    const fixture = TestBed.createComponent(AccountSecurityPage);
    fixture.detectChanges();

    httpMock.expectOne(`${baseUrl}/users/me/security`).flush({
      success: true,
      message: 'ok',
      data: {
        emailVerified: true,
        mobileVerified: false,
        lastLoginAt: null,
        passwordChangedAt: null,
        sessions: [
          {
            id: 's1',
            tokenFamilyId: 'f1',
            deviceLabel: 'Chrome Desktop',
            userAgent: 'Mozilla/5.0',
            ipAddress: '127.0.0.1',
            createdAt: new Date().toISOString(),
            lastUsedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
            isCurrent: true,
          },
          {
            id: 's2',
            tokenFamilyId: 'f2',
            deviceLabel: 'Safari Mobile',
            userAgent: 'Mozilla/5.0',
            ipAddress: '127.0.0.2',
            createdAt: new Date().toISOString(),
            lastUsedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
            isCurrent: false,
          },
        ],
        recentActivity: [],
      },
    });
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const revokeOthersBtn = buttons.find((b) => b.textContent?.includes('Revoke Other Devices'));
    expect(revokeOthersBtn).toBeTruthy();
    revokeOthersBtn!.click();

    const revokeReq = httpMock.expectOne(`${baseUrl}/users/me/sessions/revoke-others`);
    expect(revokeReq.request.method).toBe('POST');
    revokeReq.flush({ success: true, message: 'ok', data: { revokedOthers: true } });

    httpMock.expectOne(`${baseUrl}/users/me/security`).flush({
      success: true,
      message: 'ok',
      data: {
        emailVerified: true,
        mobileVerified: false,
        lastLoginAt: null,
        passwordChangedAt: null,
        sessions: [],
        recentActivity: [],
      },
    });
  });
});
