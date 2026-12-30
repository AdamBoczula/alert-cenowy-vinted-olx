import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Alert, Button, Card, Input } from '../../components/ui';
import { useRegisterForm } from './useRegisterForm';

export function RegisterPage() {
  const { t } = useTranslation();
  const { form, formErrors, isSubmitting, handleSubmit } = useRegisterForm();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-sm font-semibold text-blue-600">
            {t('common.appName')}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t('auth.register.title')}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {t('auth.register.subtitle')}
          </p>
        </div>

        {formErrors.length > 0 && (
          <Alert variant="error" className="mb-4">
            {formErrors.length === 1 ? (
              <p>{formErrors[0]}</p>
            ) : (
              <ul className="list-disc space-y-1 pl-4">
                {formErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <form.Field name="email">
            {(field) => {
              const error = field.state.meta.errors[0];
              return (
                <Input
                  label={t('common.emailLabel')}
                  type="email"
                  name={field.name}
                  autoComplete="email"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  error={typeof error === 'string' ? error : undefined}
                  disabled={isSubmitting}
                />
              );
            }}
          </form.Field>

          <form.Field name="password">
            {(field) => {
              const error = field.state.meta.errors[0];
              return (
                <Input
                  label={t('common.passwordLabel')}
                  type="password"
                  name={field.name}
                  autoComplete="new-password"
                  hint={t('auth.register.passwordHint', {
                    min: AUTH_PASSWORD_MIN_LENGTH,
                    max: AUTH_PASSWORD_MAX_LENGTH,
                  })}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  error={typeof error === 'string' ? error : undefined}
                  disabled={isSubmitting}
                />
              );
            }}
          </form.Field>

          <form.Field name="confirmPassword">
            {(field) => {
              const error = field.state.meta.errors[0];
              return (
                <Input
                  label={t('common.confirmPasswordLabel')}
                  type="password"
                  name={field.name}
                  autoComplete="new-password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  error={typeof error === 'string' ? error : undefined}
                  disabled={isSubmitting}
                />
              );
            }}
          </form.Field>

          <Button type="submit" fullWidth isLoading={isSubmitting}>
            {t('auth.register.submit')}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          {t('auth.register.hasAccount')}{' '}
          <Link
            to="/login"
            className="inline-block py-1 font-medium text-blue-700 hover:underline"
          >
            {t('auth.register.loginLink')}
          </Link>
        </p>
      </Card>
    </main>
  );
}
