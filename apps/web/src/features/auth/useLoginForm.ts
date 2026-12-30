import type { LoginRequest } from '@alert-cenowy/shared';
import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { getApiErrorMessages } from '../../lib/api/apiError';
import { useAuth } from './useAuth';
import { normalizeEmail, validateLoginForm } from './validation';

export function useLoginForm() {
  const { login, bootstrapWarning } = useAuth();
  const navigate = useNavigate();

  const loginMutation = useMutation({
    mutationFn: (payload: LoginRequest) => login(payload),
  });

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    validators: {
      onSubmit: ({ value }) => {
        const errors = validateLoginForm(value);
        if (errors.email || errors.password) {
          return { fields: errors };
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      loginMutation.reset();
      try {
        await loginMutation.mutateAsync({
          email: normalizeEmail(value.email),
          password: value.password,
        });
        void navigate('/', { replace: true });
      } catch {
        // Error is captured by loginMutation and mapped for display below.
      }
    },
  });

  const isSubmitting = loginMutation.isPending;
  const formErrors = loginMutation.error
    ? getApiErrorMessages(loginMutation.error, 'login')
    : [];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || form.state.isSubmitting) {
      return;
    }
    loginMutation.reset();
    void form.handleSubmit();
  };

  return {
    form,
    bootstrapWarning,
    formErrors,
    isSubmitting,
    handleSubmit,
  };
}
