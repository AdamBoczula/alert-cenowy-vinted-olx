import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet } from 'react-router';
import { Spinner } from '../../components/ui';
import { useAuth } from './useAuth';

export interface RouteGuardProps {
  children?: ReactNode;
}

export function SessionLoadingScreen() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div
        role="status"
        className="flex flex-col items-center gap-3 text-center text-slate-700"
      >
        <Spinner className="h-8 w-8 text-blue-600" />
        <p className="text-sm font-medium">{t('auth.session.checking')}</p>
      </div>
    </main>
  );
}

export function ProtectedRoute({ children }: RouteGuardProps) {
  const { status } = useAuth();

  if (status === 'initializing') {
    return <SessionLoadingScreen />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function GuestOnlyRoute({ children }: RouteGuardProps) {
  const { status } = useAuth();

  if (status === 'initializing') {
    return <SessionLoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
