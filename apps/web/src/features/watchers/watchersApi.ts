import type {
  CreateWatcherRequest,
  UpdateWatcherRequest,
  Watcher,
  WatchersFilterParams,
} from '@alert-cenowy/shared';
import { apiClient } from '../../lib/api/apiClient';

export function buildWatchersQueryString(
  filters: WatchersFilterParams = {},
): string {
  const params = new URLSearchParams();

  if (filters.platform !== undefined) {
    params.set('platform', filters.platform);
  }

  if (typeof filters.isActive === 'boolean') {
    params.set('isActive', String(filters.isActive));
  }

  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
}

export function listWatchers(
  filters: WatchersFilterParams = {},
  signal?: AbortSignal,
): Promise<Watcher[]> {
  return apiClient.get<Watcher[]>(
    `/api/watchers${buildWatchersQueryString(filters)}`,
    signal ? { signal } : undefined,
  );
}

export function getWatcher(id: string, signal?: AbortSignal): Promise<Watcher> {
  return apiClient.get<Watcher>(
    `/api/watchers/${encodeURIComponent(id)}`,
    signal ? { signal } : undefined,
  );
}

export function createWatcher(payload: CreateWatcherRequest): Promise<Watcher> {
  return apiClient.post<Watcher>('/api/watchers', payload);
}

export function updateWatcher(
  id: string,
  payload: UpdateWatcherRequest,
): Promise<Watcher> {
  return apiClient.patch<Watcher>(
    `/api/watchers/${encodeURIComponent(id)}`,
    payload,
  );
}

export function deleteWatcher(id: string): Promise<void> {
  return apiClient.delete<void>(`/api/watchers/${encodeURIComponent(id)}`);
}
