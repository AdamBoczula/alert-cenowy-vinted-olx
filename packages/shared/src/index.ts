export const PLATFORMS = ['OLX', 'VINTED'] as const;

export type Platform = (typeof PLATFORMS)[number];

export function isPlatform(value: unknown): value is Platform {
  return (
    typeof value === 'string' &&
    (PLATFORMS as readonly string[]).includes(value)
  );
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
}

export type DatabaseStatus = 'up' | 'down';

export interface ReadinessResponse {
  status: 'ok' | 'error';
  service: string;
  timestamp: string;
  database: DatabaseStatus;
}

export * from './auth.js';
export * from './api-error.js';
export * from './watchers.js';
