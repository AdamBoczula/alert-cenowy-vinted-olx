import type { Watcher } from '@alert-cenowy/shared';
import { useForm } from '@tanstack/react-form';
import type { FormEvent } from 'react';
import { getApiErrorMessages } from '../../lib/api/apiError';
import {
  useCreateWatcherMutation,
  useUpdateWatcherMutation,
} from './useWatchers';
import {
  buildCreateWatcherPayload,
  buildUpdateWatcherPayload,
  createInitialWatcherFormValues,
  validateWatcherForm,
} from './watcherFormModel';

export interface UseWatcherFormOptions {
  watcher?: Watcher | null;
  onSaved: (watcher: Watcher, mode: 'create' | 'edit') => void;
}

export function useWatcherForm({ watcher, onSaved }: UseWatcherFormOptions) {
  const isEditing = Boolean(watcher);
  const createMutation = useCreateWatcherMutation();
  const updateMutation = useUpdateWatcherMutation();

  const form = useForm({
    defaultValues: createInitialWatcherFormValues(watcher),
    validators: {
      onSubmit: ({ value }) => {
        const errors = validateWatcherForm(value);
        if (Object.keys(errors).length > 0) {
          return { fields: errors };
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      createMutation.reset();
      updateMutation.reset();
      try {
        if (watcher) {
          const updated = await updateMutation.mutateAsync({
            id: watcher.id,
            payload: buildUpdateWatcherPayload(value),
          });
          onSaved(updated, 'edit');
        } else {
          const created = await createMutation.mutateAsync(
            buildCreateWatcherPayload(value),
          );
          onSaved(created, 'create');
        }
      } catch {
        // Error is captured by the mutation state and rendered in role="alert".
      }
    },
  });

  const activeError = watcher ? updateMutation.error : createMutation.error;
  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const formErrors = activeError
    ? getApiErrorMessages(activeError, 'watchers')
    : [];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || form.state.isSubmitting) {
      return;
    }
    createMutation.reset();
    updateMutation.reset();
    void form.handleSubmit();
  };

  return {
    form,
    isEditing,
    isSubmitting,
    formErrors,
    handleSubmit,
  };
}

export type WatcherFormApi = ReturnType<typeof useWatcherForm>['form'];
