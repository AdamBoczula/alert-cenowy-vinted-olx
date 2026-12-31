import {
  isPlatform,
  PLATFORMS,
  type WatchersFilterParams,
} from '@alert-cenowy/shared';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui';

export interface WatcherFiltersProps {
  filters: WatchersFilterParams;
  onChange: (next: WatchersFilterParams) => void;
  onReset: () => void;
  disabled?: boolean;
}

function hasActiveWatcherFilters(filters: WatchersFilterParams): boolean {
  return filters.platform !== undefined || filters.isActive !== undefined;
}

export function WatcherFilters({
  filters,
  onChange,
  onReset,
  disabled = false,
}: WatcherFiltersProps) {
  const { t } = useTranslation();
  const platformSelectId = useId();
  const statusSelectId = useId();
  const hasFilters = hasActiveWatcherFilters(filters);

  const statusValue =
    filters.isActive === undefined ? '' : String(filters.isActive);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-[140px] flex-1 space-y-1 sm:flex-none">
        <label
          htmlFor={platformSelectId}
          className="block text-xs font-medium text-slate-700"
        >
          {t('watchers.filters.platformLabel')}
        </label>
        <select
          id={platformSelectId}
          value={filters.platform ?? ''}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            onChange({
              ...filters,
              platform: isPlatform(value) ? value : undefined,
            });
          }}
          className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
        >
          <option value="">{t('watchers.filters.platformAll')}</option>
          {PLATFORMS.map((platform) => (
            <option key={platform} value={platform}>
              {t(`watchers.platforms.${platform}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-[140px] flex-1 space-y-1 sm:flex-none">
        <label
          htmlFor={statusSelectId}
          className="block text-xs font-medium text-slate-700"
        >
          {t('watchers.filters.statusLabel')}
        </label>
        <select
          id={statusSelectId}
          value={statusValue}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            onChange({
              ...filters,
              isActive:
                value === 'true' ? true : value === 'false' ? false : undefined,
            });
          }}
          className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
        >
          <option value="">{t('watchers.filters.statusAll')}</option>
          <option value="true">{t('watchers.filters.statusActive')}</option>
          <option value="false">{t('watchers.filters.statusPaused')}</option>
        </select>
      </div>

      {hasFilters && (
        <Button variant="secondary" onClick={onReset} disabled={disabled}>
          {t('watchers.filters.reset')}
        </Button>
      )}
    </div>
  );
}
