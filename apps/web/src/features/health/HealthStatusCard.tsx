import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { queryKeys } from '../../app/queryClient';
import { Alert, Button, Card, Spinner } from '../../components/ui';
import { formatDateTime, formatUptime } from '../../lib/format';
import { getHealth, getReadiness } from './healthApi';

type OverallStatus = 'checking' | 'ok' | 'degraded' | 'offline';

const statusMeta: Record<
  OverallStatus,
  { badgeClass: string; symbol: string }
> = {
  checking: {
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    symbol: '…',
  },
  ok: {
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    symbol: '✓',
  },
  degraded: {
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    symbol: '!',
  },
  offline: {
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    symbol: '×',
  },
};

export function HealthStatusCard() {
  const { t } = useTranslation();

  const healthQuery = useQuery({
    queryKey: queryKeys.health.live,
    queryFn: getHealth,
    staleTime: 0,
    retry: false,
  });

  const readinessQuery = useQuery({
    queryKey: queryKeys.health.ready,
    queryFn: getReadiness,
    staleTime: 0,
    retry: false,
  });

  const isChecking = healthQuery.isPending || readinessQuery.isPending;
  const isRefreshing = healthQuery.isFetching || readinessQuery.isFetching;

  let overallStatus: OverallStatus = 'checking';
  if (!isChecking) {
    if (healthQuery.isError || !healthQuery.data) {
      overallStatus = 'offline';
    } else if (readinessQuery.isError || readinessQuery.data?.state !== 'ok') {
      overallStatus = 'degraded';
    } else {
      overallStatus = 'ok';
    }
  }

  const handleRefresh = () => {
    void Promise.all([healthQuery.refetch(), readinessQuery.refetch()]);
  };

  const meta = statusMeta[overallStatus];
  const lastTimestamp =
    overallStatus === 'offline'
      ? null
      : (readinessQuery.data?.data?.timestamp ??
        healthQuery.data?.timestamp ??
        null);

  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">
            {t('health.title')}
          </h2>
          <p className="text-sm text-slate-600">{t('health.subtitle')}</p>
        </div>

        <Button
          variant="secondary"
          isLoading={isRefreshing}
          onClick={handleRefresh}
          className="w-full sm:w-auto"
        >
          {t('health.refresh')}
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span
          role="status"
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${meta.badgeClass}`}
        >
          <span aria-hidden="true">{meta.symbol}</span>
          <span>{t(`health.status.${overallStatus}`)}</span>
        </span>
      </div>

      {overallStatus === 'checking' && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 text-sm text-slate-600"
        >
          <Spinner className="h-4 w-4 text-blue-600" />
          <span>{t('health.checkingMessage')}</span>
        </div>
      )}

      {overallStatus === 'offline' && (
        <Alert variant="error" className="mt-4">
          {t('health.offlineAlert')}
        </Alert>
      )}

      {overallStatus === 'degraded' && (
        <Alert variant="warning" className="mt-4">
          {t('health.degradedAlert')}
        </Alert>
      )}

      {overallStatus !== 'checking' && (
        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {t('health.metrics.apiProcess')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {healthQuery.isSuccess
                ? t('health.metrics.apiOk')
                : t('health.metrics.apiOffline')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {t('health.metrics.database')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {overallStatus === 'ok'
                ? t('health.metrics.dbUp')
                : overallStatus === 'degraded'
                  ? t('health.metrics.dbDown')
                  : t('health.metrics.dbUnknown')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {t('health.metrics.uptime')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {overallStatus !== 'offline' && healthQuery.data
                ? formatUptime(healthQuery.data.uptimeSeconds)
                : t('common.emDash')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              {t('health.metrics.lastChecked')}
            </dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {lastTimestamp
                ? formatDateTime(lastTimestamp)
                : t('common.emDash')}
            </dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
