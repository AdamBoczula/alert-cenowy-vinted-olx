import type { WatchersFilterParams } from '@alert-cenowy/shared';
import { QueryClient } from '@tanstack/react-query';

export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  health: {
    live: ['health', 'live'] as const,
    ready: ['health', 'ready'] as const,
  },
  watchers: {
    all: (userId: string) => ['watchers', userId] as const,
    list: (userId: string, filters: WatchersFilterParams = {}) =>
      [
        'watchers',
        userId,
        'list',
        {
          platform: filters.platform ?? null,
          isActive: filters.isActive ?? null,
        },
      ] as const,
    detail: (userId: string, id: string) =>
      ['watchers', userId, 'detail', id] as const,
  },
};

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createQueryClient();
