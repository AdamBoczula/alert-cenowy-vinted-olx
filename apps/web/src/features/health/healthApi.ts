import type { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { apiClient } from '../../lib/api/apiClient';
import { ApiError } from '../../lib/api/apiError';

export interface ReadinessResult {
  state: 'ok' | 'degraded';
  data: ReadinessResponse | null;
}

export function isReadinessResponse(
  value: unknown,
): value is ReadinessResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    (candidate.status === 'ok' || candidate.status === 'error') &&
    typeof candidate.service === 'string' &&
    typeof candidate.timestamp === 'string' &&
    (candidate.database === 'up' || candidate.database === 'down')
  );
}

export function getHealth(): Promise<HealthResponse> {
  return apiClient.get<HealthResponse>('/api/health', { skipAuth: true });
}

export async function getReadiness(): Promise<ReadinessResult> {
  try {
    const data = await apiClient.get<ReadinessResponse>('/api/health/ready', {
      skipAuth: true,
    });

    if (data.status === 'ok' && data.database === 'up') {
      return { state: 'ok', data };
    }

    return { state: 'degraded', data };
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 503) {
      return {
        state: 'degraded',
        data: isReadinessResponse(error.data) ? error.data : null,
      };
    }

    throw error;
  }
}
