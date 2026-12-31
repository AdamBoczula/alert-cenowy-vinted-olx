import type { CreateWatcherRequest, Watcher } from '@alert-cenowy/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../lib/api/apiClient';
import {
  buildWatchersQueryString,
  createWatcher,
  deleteWatcher,
  getWatcher,
  listWatchers,
  updateWatcher,
} from './watchersApi';

vi.mock('../../lib/api/apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const sampleWatcher: Watcher = {
  id: 'w-1',
  name: 'iPhone 13',
  platform: 'OLX',
  query: 'iphone 13',
  searchUrl: null,
  minPrice: 1000,
  maxPrice: 2000,
  aiRequirements: null,
  aiMatchThreshold: 75,
  aiReviewThreshold: 45,
  aiAnalyzeImages: false,
  isActive: true,
  createdAt: '2026-05-01T10:00:00.000Z',
  updatedAt: '2026-05-01T10:00:00.000Z',
};

describe('watchersApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds query strings accurately for optional filters', () => {
    expect(buildWatchersQueryString()).toBe('');
    expect(buildWatchersQueryString({})).toBe('');
    expect(buildWatchersQueryString({ platform: 'VINTED' })).toBe(
      '?platform=VINTED',
    );
    expect(buildWatchersQueryString({ isActive: true })).toBe('?isActive=true');
    expect(buildWatchersQueryString({ isActive: false })).toBe(
      '?isActive=false',
    );
    expect(buildWatchersQueryString({ platform: 'OLX', isActive: false })).toBe(
      '?platform=OLX&isActive=false',
    );
  });

  it('calls GET /api/watchers with serialized filters', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce([sampleWatcher]);

    const result = await listWatchers({ platform: 'OLX', isActive: true });

    expect(result).toEqual([sampleWatcher]);
    expect(apiClient.get).toHaveBeenCalledWith(
      '/api/watchers?platform=OLX&isActive=true',
      undefined,
    );
  });

  it('calls GET /api/watchers/:id with encoded id', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(sampleWatcher);

    const result = await getWatcher('id with/slash');

    expect(result).toEqual(sampleWatcher);
    expect(apiClient.get).toHaveBeenCalledWith(
      '/api/watchers/id%20with%2Fslash',
      undefined,
    );
  });

  it('calls POST /api/watchers with create payload', async () => {
    const payload: CreateWatcherRequest = {
      name: 'iPhone 13',
      platform: 'OLX',
      query: 'iphone 13',
      minPrice: 1000,
      maxPrice: 2000,
    };
    vi.mocked(apiClient.post).mockResolvedValueOnce(sampleWatcher);

    const result = await createWatcher(payload);

    expect(result).toEqual(sampleWatcher);
    expect(apiClient.post).toHaveBeenCalledWith('/api/watchers', payload);
  });

  it('calls PATCH /api/watchers/:id with update payload including explicit nulls', async () => {
    const payload = {
      query: null,
      minPrice: null,
      maxPrice: null,
      searchUrl: 'https://www.olx.pl/oferty/q-iphone-13/',
    };
    vi.mocked(apiClient.patch).mockResolvedValueOnce(sampleWatcher);

    const result = await updateWatcher('w-1', payload);

    expect(result).toEqual(sampleWatcher);
    expect(apiClient.patch).toHaveBeenCalledWith('/api/watchers/w-1', payload);
  });

  it('calls DELETE /api/watchers/:id', async () => {
    vi.mocked(apiClient.delete).mockResolvedValueOnce(undefined);

    await deleteWatcher('w-1');

    expect(apiClient.delete).toHaveBeenCalledWith('/api/watchers/w-1');
  });
});
