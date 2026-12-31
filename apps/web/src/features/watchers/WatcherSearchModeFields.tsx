import {
  WATCHER_PRICE_MAX,
  WATCHER_PRICE_MIN,
  WATCHER_QUERY_MAX_LENGTH,
  WATCHER_QUERY_MIN_LENGTH,
  WATCHER_SEARCH_URL_EXAMPLES,
  type WatcherSearchMode,
} from '@alert-cenowy/shared';
import { useId, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '../../components/ui';
import type { WatcherFormApi } from './useWatcherForm';
import { formatAllowedHosts } from './watcherFormModel';

export interface WatcherSearchModeFieldsProps {
  form: WatcherFormApi;
  isSubmitting: boolean;
}

export function WatcherSearchModeFields({
  form,
  isSubmitting,
}: WatcherSearchModeFieldsProps) {
  const { t } = useTranslation();
  const searchModeLabelId = useId();
  const queryModeRadioRef = useRef<HTMLButtonElement | null>(null);
  const searchUrlModeRadioRef = useRef<HTMLButtonElement | null>(null);

  const handleModeKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentMode: WatcherSearchMode,
    setMode: (next: WatcherSearchMode) => void,
  ) => {
    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      event.preventDefault();
      const nextMode: WatcherSearchMode =
        currentMode === 'query' ? 'searchUrl' : 'query';
      setMode(nextMode);
      if (nextMode === 'query') {
        queryModeRadioRef.current?.focus();
      } else {
        searchUrlModeRadioRef.current?.focus();
      }
    }
  };

  return (
    <form.Field name="searchMode">
      {(modeField) => {
        const mode = modeField.state.value;
        const setMode = (nextMode: WatcherSearchMode) => {
          if (nextMode !== mode) {
            modeField.handleChange(nextMode);
          }
        };

        return (
          <div className="space-y-3">
            <span
              id={searchModeLabelId}
              className="block text-sm font-medium text-slate-800"
            >
              {t('watchers.form.searchModeLabel')}
            </span>

            <div
              role="radiogroup"
              aria-labelledby={searchModeLabelId}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              <button
                ref={queryModeRadioRef}
                type="button"
                role="radio"
                aria-checked={mode === 'query'}
                disabled={isSubmitting}
                tabIndex={mode === 'query' ? 0 : -1}
                onClick={() => setMode('query')}
                onKeyDown={(event) => handleModeKeyDown(event, mode, setMode)}
                className={`min-h-10 cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                  mode === 'query'
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('watchers.form.modeQuery')}
              </button>

              <button
                ref={searchUrlModeRadioRef}
                type="button"
                role="radio"
                aria-checked={mode === 'searchUrl'}
                disabled={isSubmitting}
                tabIndex={mode === 'searchUrl' ? 0 : -1}
                onClick={() => setMode('searchUrl')}
                onKeyDown={(event) => handleModeKeyDown(event, mode, setMode)}
                className={`min-h-10 cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                  mode === 'searchUrl'
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('watchers.form.modeSearchUrl')}
              </button>
            </div>

            {mode === 'query' ? (
              <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <form.Field name="query">
                  {(field) => {
                    const error = field.state.meta.errors[0];
                    return (
                      <Input
                        label={t('watchers.form.queryLabel')}
                        placeholder={t('watchers.form.queryPlaceholder')}
                        hint={t('watchers.form.queryHint', {
                          min: WATCHER_QUERY_MIN_LENGTH,
                          max: WATCHER_QUERY_MAX_LENGTH,
                        })}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        error={typeof error === 'string' ? error : undefined}
                        disabled={isSubmitting}
                      />
                    );
                  }}
                </form.Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <form.Field name="minPrice">
                    {(field) => {
                      const error = field.state.meta.errors[0];
                      return (
                        <Input
                          label={t('watchers.form.minPriceLabel')}
                          placeholder={t('watchers.form.minPricePlaceholder')}
                          type="number"
                          inputMode="numeric"
                          min={WATCHER_PRICE_MIN}
                          max={WATCHER_PRICE_MAX}
                          step={1}
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          error={typeof error === 'string' ? error : undefined}
                          disabled={isSubmitting}
                        />
                      );
                    }}
                  </form.Field>

                  <form.Field name="maxPrice">
                    {(field) => {
                      const error = field.state.meta.errors[0];
                      return (
                        <Input
                          label={t('watchers.form.maxPriceLabel')}
                          placeholder={t('watchers.form.maxPricePlaceholder')}
                          type="number"
                          inputMode="numeric"
                          min={WATCHER_PRICE_MIN}
                          max={WATCHER_PRICE_MAX}
                          step={1}
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          error={typeof error === 'string' ? error : undefined}
                          disabled={isSubmitting}
                        />
                      );
                    }}
                  </form.Field>
                </div>

                <p className="text-xs text-slate-600">
                  {t('watchers.form.priceHint', {
                    min: WATCHER_PRICE_MIN,
                    max: WATCHER_PRICE_MAX,
                  })}
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <form.Subscribe selector={(state) => state.values.platform}>
                  {(selectedPlatform) => (
                    <form.Field name="searchUrl">
                      {(field) => {
                        const error = field.state.meta.errors[0];
                        return (
                          <Input
                            label={t('watchers.form.searchUrlLabel')}
                            type="url"
                            placeholder={
                              WATCHER_SEARCH_URL_EXAMPLES[selectedPlatform]
                            }
                            hint={t('watchers.form.searchUrlHint', {
                              hosts: formatAllowedHosts(selectedPlatform),
                            })}
                            name={field.name}
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            error={
                              typeof error === 'string' ? error : undefined
                            }
                            disabled={isSubmitting}
                          />
                        );
                      }}
                    </form.Field>
                  )}
                </form.Subscribe>
              </div>
            )}
          </div>
        );
      }}
    </form.Field>
  );
}
