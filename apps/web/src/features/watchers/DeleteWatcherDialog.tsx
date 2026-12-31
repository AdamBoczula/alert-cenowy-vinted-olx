import type { Watcher } from '@alert-cenowy/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Modal } from '../../components/ui';

export interface DeleteWatcherDialogProps {
  watcher: Watcher | null;
  isDeleting: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (watcher: Watcher) => void;
}

interface DeleteWatcherDialogContentProps {
  watcher: Watcher;
  isDeleting: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (watcher: Watcher) => void;
}

function DeleteWatcherDialogContent({
  watcher,
  isDeleting,
  error,
  onCancel,
  onConfirm,
}: DeleteWatcherDialogContentProps) {
  const { t } = useTranslation();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  return (
    <Modal
      size="md"
      title={t('watchers.deleteDialog.title')}
      description={t('watchers.deleteDialog.description', {
        name: watcher.name,
      })}
      initialFocusRef={cancelButtonRef}
      isBusy={isDeleting}
      onClose={onCancel}
    >
      {error && (
        <Alert variant="error" className="mt-4">
          <p>{error}</p>
        </Alert>
      )}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          ref={cancelButtonRef}
          variant="secondary"
          disabled={isDeleting}
          onClick={onCancel}
        >
          {t('watchers.deleteDialog.cancelButton')}
        </Button>
        <Button
          variant="danger"
          isLoading={isDeleting}
          onClick={() => onConfirm(watcher)}
        >
          {t('watchers.deleteDialog.confirmButton')}
        </Button>
      </div>
    </Modal>
  );
}

export function DeleteWatcherDialog({
  watcher,
  isDeleting,
  error,
  onCancel,
  onConfirm,
}: DeleteWatcherDialogProps) {
  if (!watcher) {
    return null;
  }

  return (
    <DeleteWatcherDialogContent
      key={watcher.id}
      watcher={watcher}
      isDeleting={isDeleting}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
