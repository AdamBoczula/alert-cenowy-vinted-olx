import type { Watcher, WatchersFilterParams } from '@alert-cenowy/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Spinner } from '../../components/ui';
import { getApiErrorMessage } from '../../lib/api/apiError';
import { DeleteWatcherDialog } from './DeleteWatcherDialog';
import {
  useDeleteWatcherMutation,
  useToggleWatcherMutation,
  useWatchersQuery,
} from './useWatchers';
import { WatcherCard } from './WatcherCard';
import { WatcherFilters } from './WatcherFilters';
import { WatcherFormDialog } from './WatcherFormDialog';

type FormDialogState =
  { isOpen: false; watcher: null } | { isOpen: true; watcher: Watcher | null };

export function WatchersSection() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<WatchersFilterParams>({});
  const [formDialog, setFormDialog] = useState<FormDialogState>({
    isOpen: false,
    watcher: null,
  });
  const [watcherToDelete, setWatcherToDelete] = useState<Watcher | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleErrors, setToggleErrors] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const watchersQuery = useWatchersQuery(filters);
  const toggleMutation = useToggleWatcherMutation();
  const deleteMutation = useDeleteWatcherMutation();

  const activeFilters =
    filters.platform !== undefined || filters.isActive !== undefined;

  const handleOpenCreate = () => {
    setStatusMessage(null);
    setFormDialog({ isOpen: true, watcher: null });
  };

  const handleOpenEdit = (watcher: Watcher) => {
    setStatusMessage(null);
    setFormDialog({ isOpen: true, watcher });
  };

  const handleCloseForm = useCallback(() => {
    setFormDialog({ isOpen: false, watcher: null });
  }, []);

  const handleSaved = useCallback(
    (savedWatcher: Watcher, mode: 'create' | 'edit') => {
      setFormDialog({ isOpen: false, watcher: null });
      setStatusMessage(
        mode === 'create'
          ? t('watchers.feedback.created', { name: savedWatcher.name })
          : t('watchers.feedback.updated', { name: savedWatcher.name }),
      );
    },
    [t],
  );

  const handleToggleActive = async (watcher: Watcher) => {
    if (togglingId === watcher.id) {
      return;
    }

    setStatusMessage(null);
    setToggleErrors((prev) => {
      if (!(watcher.id in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[watcher.id];
      return next;
    });
    setTogglingId(watcher.id);

    try {
      const updated = await toggleMutation.mutateAsync({
        id: watcher.id,
        isActive: !watcher.isActive,
      });
      setStatusMessage(
        updated.isActive
          ? t('watchers.feedback.resumed', { name: updated.name })
          : t('watchers.feedback.paused', { name: updated.name }),
      );
    } catch (error) {
      const message = getApiErrorMessage(error, 'watchers');
      setToggleErrors((prev) => ({
        ...prev,
        [watcher.id]: message,
      }));
    } finally {
      setTogglingId((current) => (current === watcher.id ? null : current));
    }
  };

  const handleOpenDelete = (watcher: Watcher) => {
    setDeleteError(null);
    setStatusMessage(null);
    setWatcherToDelete(watcher);
  };

  const handleCancelDelete = useCallback(() => {
    setDeleteError(null);
    setWatcherToDelete(null);
  }, []);

  const handleConfirmDelete = async (watcher: Watcher) => {
    if (deleteMutation.isPending) {
      return;
    }
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(watcher.id);
      setWatcherToDelete(null);
      setStatusMessage(t('watchers.feedback.deleted', { name: watcher.name }));
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, 'watchers'));
    }
  };

  const handleResetFilters = () => {
    setFilters({});
  };

  return (
    <>
      <Card>
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">
              {t('watchers.title')}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              {t('watchers.subtitle')}
            </p>
          </div>

          <Button onClick={handleOpenCreate} className="shrink-0 self-start">
            {t('watchers.addButton')}
          </Button>
        </div>

        {statusMessage && (
          <Alert variant="success" className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words">{statusMessage}</p>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="shrink-0 cursor-pointer text-xs font-medium text-emerald-900 underline hover:text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                {t('watchers.feedback.dismiss')}
              </button>
            </div>
          </Alert>
        )}

        <div className="mt-4">
          <WatcherFilters
            filters={filters}
            onChange={setFilters}
            onReset={handleResetFilters}
          />
        </div>

        <div className="mt-5">
          {watchersQuery.isPending && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-600"
            >
              <Spinner className="h-4 w-4 text-blue-600" />
              <span>{t('watchers.loading')}</span>
            </div>
          )}

          {watchersQuery.isError && (
            <Alert variant="error">
              <p>{getApiErrorMessage(watchersQuery.error, 'watchers')}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  void watchersQuery.refetch();
                }}
                className="mt-3"
              >
                {t('common.retry')}
              </Button>
            </Alert>
          )}

          {watchersQuery.isSuccess && watchersQuery.data.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
              <h3 className="text-base font-semibold text-slate-900">
                {activeFilters
                  ? t('watchers.empty.filteredTitle')
                  : t('watchers.empty.title')}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                {activeFilters
                  ? t('watchers.empty.filteredDescription')
                  : t('watchers.empty.description')}
              </p>
              <div className="mt-4 flex justify-center">
                {activeFilters ? (
                  <Button variant="secondary" onClick={handleResetFilters}>
                    {t('watchers.filters.reset')}
                  </Button>
                ) : (
                  <Button onClick={handleOpenCreate}>
                    {t('watchers.addFirstButton')}
                  </Button>
                )}
              </div>
            </div>
          )}

          {watchersQuery.isSuccess && watchersQuery.data.length > 0 && (
            <ul aria-label={t('watchers.listLabel')} className="space-y-3">
              {watchersQuery.data.map((watcher) => (
                <li key={watcher.id} className="min-w-0">
                  <WatcherCard
                    watcher={watcher}
                    isToggling={togglingId === watcher.id}
                    toggleError={toggleErrors[watcher.id] ?? null}
                    onToggleActive={(item) => {
                      void handleToggleActive(item);
                    }}
                    onEdit={handleOpenEdit}
                    onDelete={handleOpenDelete}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <WatcherFormDialog
        isOpen={formDialog.isOpen}
        watcher={formDialog.watcher}
        onClose={handleCloseForm}
        onSaved={handleSaved}
      />

      <DeleteWatcherDialog
        watcher={watcherToDelete}
        isDeleting={deleteMutation.isPending}
        error={deleteError}
        onCancel={handleCancelDelete}
        onConfirm={(item) => {
          void handleConfirmDelete(item);
        }}
      />
    </>
  );
}
