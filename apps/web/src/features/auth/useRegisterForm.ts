import type { RegisterRequest } from '@alert-cenowy/shared';
import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { getApiErrorMessages } from '../../lib/api/apiError';
import { useAuth } from './useAuth';
import { normalizeEmail, validateRegisterForm } from './validation';

export function useRegisterForm() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const registerMutation = useMutation({
    mutationFn: (payload: RegisterRequest) => register(payload),
  });

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
    validators: {
      onSubmit: ({ value }) => {
        const errors = validateRegisterForm(value);
        if (errors.email || errors.password || errors.confirmPassword) {
          return { fields: errors };
        }
        return undefined;
      },
    },
    onSubmit: async ({ value }) => {
      registerMutation.reset();
      try {
        await registerMutation.mutateAsync({
          email: normalizeEmail(value.email),
          password: value.password,
        });
        void navigate('/', { replace: true });
      } catch {
        // Error is captured by registerMutation and mapped for display below.
      }
    },
  });

  const isSubmitting = registerMutation.isPending;
  const formErrors = registerMutation.error
    ? getApiErrorMessages(registerMutation.error, 'register')
    : [];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || form.state.isSubmitting) {
      return;
    }
    registerMutation.reset();
    void form.handleSubmit();
  };

  return {
    form,
    formErrors,
    isSubmitting,
    handleSubmit,
  };
}
