import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../features/auth/useAuth';
import { Button } from './ui';

export interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { t } = useTranslation();
  const { user, logout, isLoggingOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    void navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2 text-base font-semibold text-slate-900 hover:text-blue-700 sm:text-lg"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white"
            >
              {t('common.appShortLogo')}
            </span>
            <span className="truncate">{t('common.appName')}</span>
          </Link>

          <nav
            aria-label={t('common.accountNavLabel')}
            className="flex shrink-0 items-center gap-3"
          >
            {user && (
              <span className="hidden max-w-56 truncate text-sm text-slate-600 sm:inline">
                {user.email}
              </span>
            )}
            <Button
              variant="secondary"
              isLoading={isLoggingOut}
              onClick={() => {
                void handleLogout();
              }}
            >
              {t('common.logout')}
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
