import type {
  CreateWatcherRequest,
  UpdateWatcherRequest,
  WatchersFilterParams,
} from '@alert-cenowy/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../app/queryClient';
import { useAuth } from '../auth/useAuth';
import {
  createWatcher,
  deleteWatcher,
  listWatchers,
  updateWatcher,
} from './watchersApi';

export interface UpdateWatcherMutationVariables {
  id: string;
  payload: UpdateWatcherRequest;
}

export interface ToggleWatcherMutationVariables {
  id: string;
  isActive: boolean;
}

interface WatcherMutationContext {
  userId: string | undefined;
}

export function useWatchersQuery(filters: WatchersFilterParams = {}) {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.watchers.list(userId, filters),
    queryFn: ({ signal }) => listWatchers(filters, signal),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
  });
}

export function useCreateWatcherMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<
    Awaited<ReturnType<typeof createWatcher>>,
    Error,
    CreateWatcherRequest,
    WatcherMutationContext
  >({
    mutationFn: (payload) => createWatcher(payload),
    onMutate: () => ({ userId: user?.id }),
    onSuccess: (_data, _variables, context) => {
      const targetUserId = context?.userId ?? user?.id;
      if (targetUserId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.watchers.all(targetUserId),
        });
      }
    },
  });
}

export function useUpdateWatcherMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<
    Awaited<ReturnType<typeof updateWatcher>>,
    Error,
    UpdateWatcherMutationVariables,
    WatcherMutationContext
  >({
    mutationFn: ({ id, payload }) => updateWatcher(id, payload),
    onMutate: () => ({ userId: user?.id }),
    onSuccess: (_data, _variables, context) => {
      const targetUserId = context?.userId ?? user?.id;
      if (targetUserId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.watchers.all(targetUserId),
        });
      }
    },
  });
}

export function useToggleWatcherMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<
    Awaited<ReturnType<typeof updateWatcher>>,
    Error,
    ToggleWatcherMutationVariables,
    WatcherMutationContext
  >({
    mutationFn: ({ id, isActive }) => updateWatcher(id, { isActive }),
    onMutate: () => ({ userId: user?.id }),
    // No optimistic update — on API error the state stays aligned with the server.
    onSuccess: (_data, _variables, context) => {
      const targetUserId = context?.userId ?? user?.id;
      if (targetUserId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.watchers.all(targetUserId),
        });
      }
    },
  });
}

export function useDeleteWatcherMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation<void, Error, string, WatcherMutationContext>({
    mutationFn: (id) => deleteWatcher(id),
    onMutate: () => ({ userId: user?.id }),
    onSuccess: (_data, _variables, context) => {
      const targetUserId = context?.userId ?? user?.id;
      if (targetUserId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.watchers.all(targetUserId),
        });
      }
    },
  });
}
