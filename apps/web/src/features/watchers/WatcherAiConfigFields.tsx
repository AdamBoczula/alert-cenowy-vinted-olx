import {
  WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
  WATCHER_AI_THRESHOLD_MAX,
  WATCHER_AI_THRESHOLD_MIN,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
} from '@alert-cenowy/shared';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '../../components/ui';
import type { WatcherFormApi } from './useWatcherForm';

export interface WatcherAiConfigFieldsProps {
  form: WatcherFormApi;
  isSubmitting: boolean;
}

export function WatcherAiConfigFields({
  form,
  isSubmitting,
}: WatcherAiConfigFieldsProps) {
  const { t } = useTranslation();
  const aiRequirementsId = useId();
  const aiRequirementsHintId = useId();
  const aiRequirementsErrorId = useId();
  const aiAnalyzeImagesId = useId();
  const aiAnalyzeImagesHintId = useId();

  return (
    <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        {t('watchers.form.aiSectionTitle')}
      </legend>
      <p className="text-xs text-slate-600">
        {t('watchers.form.aiSectionDescription')}
      </p>

      <form.Field name="aiRequirements">
        {(field) => {
          const error = field.state.meta.errors[0];
          const errorMessage = typeof error === 'string' ? error : undefined;
          const describedBy = [
            aiRequirementsHintId,
            errorMessage ? aiRequirementsErrorId : null,
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <div className="space-y-1.5">
              <label
                htmlFor={aiRequirementsId}
                className="block text-sm font-medium text-slate-800"
              >
                {t('watchers.form.aiRequirementsLabel')}
              </label>
              <textarea
                id={aiRequirementsId}
                name={field.name}
                rows={3}
                placeholder={t('watchers.form.aiRequirementsPlaceholder')}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                aria-invalid={errorMessage ? true : undefined}
                aria-describedby={describedBy}
                disabled={isSubmitting}
                className={`block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-xs transition-colors placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:bg-slate-100 disabled:text-slate-500 ${
                  errorMessage
                    ? 'border-red-500 focus:border-red-600'
                    : 'border-slate-300 focus:border-blue-600'
                }`}
              />
              <p id={aiRequirementsHintId} className="text-xs text-slate-600">
                {t('watchers.form.aiRequirementsHint', {
                  max: WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
                })}
              </p>
              {errorMessage && (
                <p
                  id={aiRequirementsErrorId}
                  role="alert"
                  className="text-sm text-red-700"
                >
                  {errorMessage}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <form.Field name="aiMatchThreshold">
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <Input
                label={t('watchers.form.aiMatchThresholdLabel')}
                type="number"
                inputMode="numeric"
                min={WATCHER_AI_THRESHOLD_MIN}
                max={WATCHER_AI_THRESHOLD_MAX}
                step={1}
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

        <form.Field name="aiReviewThreshold">
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <Input
                label={t('watchers.form.aiReviewThresholdLabel')}
                type="number"
                inputMode="numeric"
                min={WATCHER_AI_THRESHOLD_MIN}
                max={WATCHER_AI_THRESHOLD_MAX}
                step={1}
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

      <p className="text-xs text-slate-600">
        {t('watchers.form.aiThresholdsHint', {
          match: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
          review: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
        })}
      </p>

      <form.Field name="aiAnalyzeImages">
        {(field) => (
          <div className="flex items-start gap-2.5">
            <input
              id={aiAnalyzeImagesId}
              name={field.name}
              type="checkbox"
              checked={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.checked)}
              aria-describedby={aiAnalyzeImagesHintId}
              disabled={isSubmitting}
              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
            />
            <div className="min-w-0">
              <label
                htmlFor={aiAnalyzeImagesId}
                className="block text-sm font-medium text-slate-800"
              >
                {t('watchers.form.aiAnalyzeImagesLabel')}
              </label>
              <p id={aiAnalyzeImagesHintId} className="text-xs text-slate-600">
                {t('watchers.form.aiAnalyzeImagesHint')}
              </p>
            </div>
          </div>
        )}
      </form.Field>
    </fieldset>
  );
}
