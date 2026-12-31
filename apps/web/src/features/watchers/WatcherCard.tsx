import {
  getWatcherSearchMode,
  isValidWatcherSearchUrl,
  type Watcher,
} from '@alert-cenowy/shared';
import { useTranslation } from 'react-i18next';
import { Alert, Button } from '../../components/ui';

const priceFormatter = new Intl.NumberFormat('pl-PL');

export interface WatcherCardProps {
  watcher: Watcher;
  isToggling: boolean;
  toggleError?: string | null;
  onToggleActive: (watcher: Watcher) => void;
  onEdit: (watcher: Watcher) => void;
  onDelete: (watcher: Watcher) => void;
}

export function WatcherCard({
  watcher,
  isToggling,
  toggleError,
  onToggleActive,
  onEdit,
  onDelete,
}: WatcherCardProps) {
  const { t } = useTranslation();
  const searchMode = getWatcherSearchMode(watcher);
  const safeSearchUrl =
    searchMode === 'searchUrl' &&
    watcher.searchUrl !== null &&
    isValidWatcherSearchUrl(watcher.searchUrl, watcher.platform)
      ? watcher.searchUrl
      : null;

  const formatPriceRange = () => {
    if (watcher.minPrice !== null && watcher.maxPrice !== null) {
      return t('watchers.card.priceBoth', {
        min: priceFormatter.format(watcher.minPrice),
        max: priceFormatter.format(watcher.maxPrice),
      });
    }
    if (watcher.minPrice !== null) {
      return t('watchers.card.priceMinOnly', {
        min: priceFormatter.format(watcher.minPrice),
      });
    }
    if (watcher.maxPrice !== null) {
      return t('watchers.card.priceMaxOnly', {
        max: priceFormatter.format(watcher.maxPrice),
      });
    }
    return t('watchers.card.priceAny');
  };

  const toggleAriaLabel = watcher.isActive
    ? t('watchers.card.toggleLabelActive', { name: watcher.name })
    : t('watchers.card.toggleLabelPaused', { name: watcher.name });

  return (
    <article
      className={`min-w-0 rounded-xl border p-4 transition-colors sm:p-5 ${
        watcher.isActive
          ? 'border-slate-200 bg-white'
          : 'border-slate-200 bg-slate-50/70'
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-base font-semibold text-slate-900">
              {watcher.name}
            </h3>

            <span className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
              {t(`watchers.platforms.${watcher.platform}`)}
            </span>

            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                watcher.isActive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-slate-100 text-slate-700'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  watcher.isActive ? 'bg-emerald-600' : 'bg-slate-500'
                }`}
              />
              {watcher.isActive
                ? t('watchers.status.active')
                : t('watchers.status.paused')}
            </span>
          </div>

          <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-2 text-sm text-slate-700 sm:grid-cols-2">
            {searchMode === 'query' ? (
              <>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500">
                    {t('watchers.card.modeQueryLabel')}
                  </dt>
                  <dd className="break-words font-medium text-slate-900">
                    {watcher.query}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500">
                    {t('watchers.card.priceRangeLabel')}
                  </dt>
                  <dd className="font-medium text-slate-900">
                    {formatPriceRange()}
                  </dd>
                </div>
              </>
            ) : (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">
                  {t('watchers.card.modeSearchUrlLabel')}
                </dt>
                <dd className="mt-0.5 min-w-0">
                  {safeSearchUrl ? (
                    <a
                      href={safeSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    >
                      {safeSearchUrl}
                    </a>
                  ) : (
                    <span className="break-all text-slate-700">
                      {watcher.searchUrl}{' '}
                      <span className="text-xs font-medium text-amber-800">
                        ({t('watchers.card.invalidSearchUrlWarning')})
                      </span>
                    </span>
                  )}
                </dd>
              </div>
            )}

            <div className="min-w-0">
              <dt className="text-xs font-medium text-slate-500">
                {t('watchers.card.aiThresholdsLabel')}
              </dt>
              <dd className="text-slate-800">
                {t('watchers.card.aiThresholdsValue', {
                  match: watcher.aiMatchThreshold,
                  review: watcher.aiReviewThreshold,
                })}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-xs font-medium text-slate-500">
                {t('watchers.card.aiImagesLabel')}
              </dt>
              <dd className="text-slate-800">
                {watcher.aiAnalyzeImages
                  ? t('watchers.card.aiImagesEnabled')
                  : t('watchers.card.aiImagesDisabled')}
              </dd>
            </div>

            {watcher.aiRequirements && (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">
                  {t('watchers.card.aiRequirementsLabel')}
                </dt>
                <dd className="line-clamp-2 break-words text-slate-800">
                  {watcher.aiRequirements}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <button
            type="button"
            role="switch"
            aria-checked={watcher.isActive}
            aria-busy={isToggling || undefined}
            aria-label={toggleAriaLabel}
            disabled={isToggling}
            onClick={() => onToggleActive(watcher)}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 ${
              watcher.isActive
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                watcher.isActive ? 'bg-emerald-600' : 'bg-slate-400'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                  watcher.isActive ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
            <span>
              {watcher.isActive
                ? t('watchers.status.active')
                : t('watchers.status.paused')}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => onEdit(watcher)}
              className="min-h-9 px-3 py-1.5 text-xs"
            >
              {t('watchers.card.editButton')}
            </Button>
            <Button
              variant="danger"
              onClick={() => onDelete(watcher)}
              className="min-h-9 px-3 py-1.5 text-xs"
            >
              {t('watchers.card.deleteButton')}
            </Button>
          </div>
        </div>
      </div>

      {toggleError && (
        <Alert variant="error" className="mt-3">
          <p>{toggleError}</p>
        </Alert>
      )}
    </article>
  );
}
