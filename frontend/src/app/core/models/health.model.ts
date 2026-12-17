export type DatabaseConnectionStatus =
  'connected' | 'connecting' | 'disconnecting' | 'disconnected' | 'unknown';

export interface HealthCheckData {
  readonly application: string;
  readonly apiStatus: 'operational' | 'degraded';
  readonly serverStatus: 'running';
  readonly databaseStatus: DatabaseConnectionStatus;
  readonly environment: string;
  readonly timestamp: string;
}
