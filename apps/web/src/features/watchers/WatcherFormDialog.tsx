import { PLATFORMS, type Platform, type Watcher } from '@alert-cenowy/shared';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Input, Modal } from '../../components/ui';
import { useWatcherForm } from './useWatcherForm';
import { WatcherAiConfigFields } from './WatcherAiConfigFields';
import { WatcherSearchModeFields } from './WatcherSearchModeFields';

export interface WatcherFormDialogProps {
  isOpen: boolean;
  watcher?: Watcher | null;
  onClose: () => void;
  onSaved: (watcher: Watcher, mode: 'create' | 'edit') => void;
}

interface WatcherFormDialogContentProps {
  watcher?: Watcher | null;
  onClose: () => void;
  onSaved: (watcher: Watcher, mode: 'create' | 'edit') => void;
}

function WatcherFormDialogContent({
  watcher,
  onClose,
  onSaved,
}: WatcherFormDialogContentProps) {
  const { t } = useTranslation();
  const platformId = useId();
  const isActiveId = useId();
  const isActiveHintId = useId();
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const { form, isEditing, isSubmitting, formErrors, handleSubmit } =
    useWatcherForm({ watcher, onSaved });

  return (
    <Modal
      size="xl"
      title={
        isEditing
          ? t('watchers.form.editTitle')
          : t('watchers.form.createTitle')
      }
      description={
        isEditing
          ? t('watchers.form.editSubtitle')
          : t('watchers.form.createSubtitle')
      }
      closeButtonLabel={t('watchers.form.closeButtonLabel')}
      initialFocusRef={nameInputRef}
      isBusy={isSubmitting}
      onClose={onClose}
    >
      {formErrors.length > 0 && (
        <Alert variant="error" className="mt-4">
          {formErrors.length === 1 ? (
            <p>{formErrors[0]}</p>
          ) : (
            <ul className="list-disc space-y-1 pl-4">
              {formErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <form.Field name="name">
              {(field) => {
                const error = field.state.meta.errors[0];
                return (
                  <Input
                    ref={nameInputRef}
                    label={t('watchers.form.nameLabel')}
                    placeholder={t('watchers.form.namePlaceholder')}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    error={typeof error === 'string' ? error : undefined}
                    disabled={isSubmitting}
                  />
                );
              }}
            </form.Field>
          </div>

          <form.Field name="platform">
            {(field) => (
              <div className="space-y-1.5">
                <label
                  htmlFor={platformId}
                  className="block text-sm font-medium text-slate-800"
                >
                  {t('watchers.form.platformLabel')}
                </label>
                <select
                  id={platformId}
                  name={field.name}
                  value={field.state.value}
                  disabled={isSubmitting}
                  onBlur={field.handleBlur}
                  onChange={(event) =>
                    field.handleChange(event.target.value as Platform)
                  }
                  className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {PLATFORMS.map((platform) => (
                    <option key={platform} value={platform}>
                      {t(`watchers.platforms.${platform}`)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form.Field>
        </div>

        <WatcherSearchModeFields form={form} isSubmitting={isSubmitting} />
        <WatcherAiConfigFields form={form} isSubmitting={isSubmitting} />

        <form.Field name="isActive">
          {(field) => (
            <div className="flex items-start gap-2.5">
              <input
                id={isActiveId}
                name={field.name}
                type="checkbox"
                checked={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.checked)}
                aria-describedby={isActiveHintId}
                disabled={isSubmitting}
                className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
              />
              <div className="min-w-0">
                <label
                  htmlFor={isActiveId}
                  className="block text-sm font-medium text-slate-800"
                >
                  {t('watchers.form.isActiveLabel')}
                </label>
                <p id={isActiveHintId} className="text-xs text-slate-600">
                  {t('watchers.form.isActiveHint')}
                </p>
              </div>
            </div>
          )}
        </form.Field>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {t('watchers.form.cancelButton')}
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isEditing
              ? t('watchers.form.editSubmit')
              : t('watchers.form.createSubmit')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function WatcherFormDialog({
  isOpen,
  watcher,
  onClose,
  onSaved,
}: WatcherFormDialogProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <WatcherFormDialogContent
      key={watcher?.id ?? 'new'}
      watcher={watcher}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
