import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { i18n } from '../../i18n';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface LoginFormValues {
  email: string;
  password: string;
}

export interface LoginFormErrors {
  email?: string;
  password?: string;
}

export interface RegisterFormValues {
  email: string;
  password: string;
  confirmPassword: string;
}

export interface RegisterFormErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function validateEmail(rawEmail: string): string | undefined {
  const trimmed = rawEmail.trim();

  if (!trimmed) {
    return i18n.t('auth.validation.emailRequired');
  }

  if (trimmed.length > AUTH_EMAIL_MAX_LENGTH) {
    return i18n.t('auth.validation.emailMaxLength', {
      max: AUTH_EMAIL_MAX_LENGTH,
    });
  }

  if (!EMAIL_PATTERN.test(trimmed)) {
    return i18n.t('auth.validation.emailInvalid');
  }

  return undefined;
}

export function validateLoginForm(values: LoginFormValues): LoginFormErrors {
  const errors: LoginFormErrors = {};

  const emailError = validateEmail(values.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (values.password.length === 0) {
    errors.password = i18n.t('auth.validation.passwordRequired');
  } else if (values.password.length > AUTH_PASSWORD_MAX_LENGTH) {
    errors.password = i18n.t('auth.validation.passwordMaxLength', {
      max: AUTH_PASSWORD_MAX_LENGTH,
    });
  }

  return errors;
}

export function validateRegisterForm(
  values: RegisterFormValues,
): RegisterFormErrors {
  const errors: RegisterFormErrors = {};

  const emailError = validateEmail(values.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (values.password.length === 0) {
    errors.password = i18n.t('auth.validation.passwordRequired');
  } else if (values.password.length < AUTH_PASSWORD_MIN_LENGTH) {
    errors.password = i18n.t('auth.validation.passwordMinLength', {
      min: AUTH_PASSWORD_MIN_LENGTH,
    });
  } else if (values.password.length > AUTH_PASSWORD_MAX_LENGTH) {
    errors.password = i18n.t('auth.validation.passwordMaxLength', {
      max: AUTH_PASSWORD_MAX_LENGTH,
    });
  }

  if (values.confirmPassword.length === 0) {
    errors.confirmPassword = i18n.t('auth.validation.confirmPasswordRequired');
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = i18n.t('auth.validation.passwordsMismatch');
  }

  return errors;
}
