import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Card } from '../components/ui';
import { useAuth } from '../features/auth/useAuth';

export function NotFoundPage() {
  const { t } = useTranslation();
  const { status } = useAuth();
  const isAuthenticated = status === 'authenticated';
  const backTarget = isAuthenticated ? '/' : '/login';
  const backLabel = isAuthenticated
    ? t('notFound.backToDashboard')
    : t('notFound.backToLogin');

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md text-center">
        <p className="text-sm font-semibold text-blue-600">
          {t('notFound.eyebrow')}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          {t('notFound.title')}
        </h1>
        <p className="mt-3 text-sm text-slate-600">
          {t('notFound.description')}
        </p>
        <div className="mt-6">
          <Link
            to={backTarget}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            {backLabel}
          </Link>
        </div>
      </Card>
    </main>
  );
}
