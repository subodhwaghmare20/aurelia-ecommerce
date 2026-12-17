export type SecurityEventSeverity = 'low' | 'medium' | 'high' | 'critical';
export type SecurityEventStatus = 'new' | 'investigating' | 'resolved' | 'dismissed';

export interface AdminSecurityEventItem {
  readonly id: string;
  readonly eventType: string;
  readonly severity: SecurityEventSeverity;
  readonly actorUserId: string | null;
  readonly actorType: 'customer' | 'admin' | 'system' | 'external_provider';
  readonly relatedResource: string;
  readonly ipAddress: string;
  readonly description: string;
  readonly detectionRule: string;
  readonly thresholdValue: number;
  readonly observedCount: number;
  readonly status: SecurityEventStatus;
  readonly assignedToId: string | null;
  readonly investigationNotes: readonly {
    readonly id: string;
    readonly authorId: string;
    readonly authorName: string;
    readonly note: string;
    readonly createdAt: string;
  }[];
  readonly resolutionSummary: string | null;
  readonly resolvedAt: string | null;
  readonly correlationId: string;
  readonly detectedAt: string;
  readonly createdAt: string;
}

export interface AdminSecurityOverview {
  readonly openEventsCount: number;
  readonly investigatingEventsCount: number;
  readonly criticalOrHighOpenCount: number;
  readonly failedLoginsLast24h: number;
  readonly rateLimitIncidentsLast24h: number;
  readonly sessionRevocationsLast24h: number;
  readonly activeSessionsCount: number;
  readonly adminActionsLast24h: number;
  readonly recentEvents: readonly AdminSecurityEventItem[];
}

export interface AdminSecurityTrendPoint {
  readonly date: string;
  readonly failedLogins: number;
  readonly blockedRequests: number;
  readonly securityEvents: number;
  readonly adminActions: number;
}

export interface AdminAuditLogItem {
  readonly id: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly actorType: 'customer' | 'admin' | 'system' | 'external_provider';
  readonly actorUserId: string | null;
  readonly action: string;
  readonly targetResource: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly description: string;
  readonly previousStateSummary: Record<string, unknown> | null;
  readonly newStateSummary: Record<string, unknown> | null;
  readonly metadata: Record<string, unknown>;
  readonly correlationId: string;
  readonly maskedIdentifier: string;
  readonly ipAddress: string;
  readonly outcome: 'success' | 'failure' | 'blocked';
  readonly reason: string;
  readonly sequenceNumber: number | null;
  readonly hashVersion: number;
  readonly recordHash: string | null;
  readonly previousHash: string | null;
  readonly createdAt: string;
}

export interface AdminAuditIntegrityReport {
  readonly valid: boolean;
  readonly checkedAt: string;
  readonly totalInspected: number;
  readonly chainedRecordsVerified: number;
  readonly legacyRecordsSkipped: number;
  readonly firstBrokenSequence: number | null;
  readonly firstBrokenId: string | null;
  readonly brokenReason: string | null;
  readonly disclaimer: string;
}

export interface AdminSecuritySessionItem {
  readonly id: string;
  readonly userId: string;
  readonly userEmail: string | null;
  readonly userName: string | null;
  readonly tokenFamilyId: string;
  readonly deviceLabel: string;
  readonly userAgent: string;
  readonly ipAddress: string;
  readonly rememberMe: boolean;
  readonly isActive: boolean;
  readonly revokedAt: string | null;
  readonly revocationReason: string | null;
  readonly lastUsedAt: string;
  readonly expiresAt: string;
  readonly createdAt: string;
}

export interface AdminSecuritySettingsSummary {
  readonly environment: string;
  readonly jwtAccessExpiry: string;
  readonly jwtRefreshExpiry: string;
  readonly cookieSecure: boolean;
  readonly cookieSameSite: string;
  readonly auditRetentionDays: number;
  readonly suspiciousFailedLoginsThreshold: number;
  readonly suspiciousWindowMs: number;
  readonly rateLimitSpikeThreshold: number;
  readonly allowedCorsOriginsCount: number;
  readonly paymentEnvironment: string;
  readonly emailProvider: string;
  readonly controlsDisclaimer: string;
}
