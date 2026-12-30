import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { queryKeys } from '../../app/queryClient';
import { AppLayout } from '../../components/AppLayout';
import { Alert, Button, Card, Spinner } from '../../components/ui';
import { getApiErrorMessage } from '../../lib/api/apiError';
import { formatDate } from '../../lib/format';
import { getCurrentUser } from '../auth/authApi';
import { HealthStatusCard } from '../health/HealthStatusCard';
import { WatchersPlaceholder } from './WatchersPlaceholder';

export function DashboardPage() {
  const { t } = useTranslation();
  const meQuery = useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: () => getCurrentUser(),
    staleTime: 30_000,
    retry: false,
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t('dashboard.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t('dashboard.subtitle')}
          </p>
        </div>

        <section aria-labelledby="profile-heading">
          <Card>
            <h2
              id="profile-heading"
              className="text-lg font-semibold text-slate-900"
            >
              {t('dashboard.profileTitle')}
            </h2>

            {meQuery.isPending && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 text-sm text-slate-600"
              >
                <Spinner className="h-4 w-4 text-blue-600" />
                <span>{t('dashboard.profileLoading')}</span>
              </div>
            )}

            {meQuery.isError && (
              <Alert variant="error" className="mt-4">
                <p>{getApiErrorMessage(meQuery.error)}</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void meQuery.refetch();
                  }}
                  className="mt-3"
                >
                  {t('common.retry')}
                </Button>
              </Alert>
            )}

            {meQuery.isSuccess && (
              <dl className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    {t('common.emailLabel')}
                  </dt>
                  <dd className="mt-0.5 break-all font-medium text-slate-900">
                    {meQuery.data.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    {t('dashboard.createdAtLabel')}
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {formatDate(meQuery.data.createdAt)}
                  </dd>
                </div>
              </dl>
            )}
          </Card>
        </section>

        <section aria-label={t('dashboard.infrastructureSectionLabel')}>
          <HealthStatusCard />
        </section>

        <section aria-label={t('dashboard.watchersSectionLabel')}>
          <WatchersPlaceholder />
        </section>
      </div>
    </AppLayout>
  );
}
