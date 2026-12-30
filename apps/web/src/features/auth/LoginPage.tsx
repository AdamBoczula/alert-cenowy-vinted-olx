import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Alert, Button, Card, Input } from '../../components/ui';
import { useLoginForm } from './useLoginForm';

export function LoginPage() {
  const { t } = useTranslation();
  const { form, bootstrapWarning, formErrors, isSubmitting, handleSubmit } =
    useLoginForm();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-sm font-semibold text-blue-600">
            {t('common.appName')}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t('auth.login.title')}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {t('auth.login.subtitle')}
          </p>
        </div>

        {bootstrapWarning && (
          <Alert variant="warning" className="mb-4">
            {t('auth.session.bootstrapWarning')}
          </Alert>
        )}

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
                  autoComplete="current-password"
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
            {t('auth.login.submit')}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          {t('auth.login.noAccount')}{' '}
          <Link
            to="/register"
            className="inline-block py-1 font-medium text-blue-700 hover:underline"
          >
            {t('auth.login.registerLink')}
          </Link>
        </p>
      </Card>
    </main>
  );
}
