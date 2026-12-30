import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';

export function WatchersPlaceholder() {
  const { t } = useTranslation();

  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {t('watchers.title')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            {t('watchers.descriptionBefore')}{' '}
            <span className="font-medium text-slate-800">
              {t('watchers.stageHighlight')}
            </span>
            {t('watchers.descriptionAfter')}
          </p>
        </div>

        <span className="inline-flex shrink-0 self-start rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
          {t('watchers.badge')}
        </span>
      </div>
    </Card>
  );
}
