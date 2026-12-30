import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { describe, expect, it } from 'vitest';
import { i18n } from './index';

describe('i18n', () => {
  it('initializes with Polish as the active and fallback language', () => {
    expect(i18n.isInitialized).toBe(true);
    expect(i18n.language).toBe('pl');
    expect(i18n.options.fallbackLng).toEqual(['pl']);
  });

  it('translates representative keys from the Polish dictionary', () => {
    expect(i18n.t('common.emailLabel')).toBe('Adres e-mail');
    expect(i18n.t('auth.login.title')).toBe('Zaloguj się');
    expect(i18n.t('health.status.ok')).toBe('OK — system sprawny');
    expect(i18n.t('errors.loginUnauthorized')).toBe(
      'Nieprawidłowy adres e-mail lub hasło.',
    );
  });

  it('interpolates min and max values in password messages', () => {
    expect(
      i18n.t('auth.register.passwordHint', {
        min: AUTH_PASSWORD_MIN_LENGTH,
        max: AUTH_PASSWORD_MAX_LENGTH,
      }),
    ).toBe(
      `Od ${AUTH_PASSWORD_MIN_LENGTH} do ${AUTH_PASSWORD_MAX_LENGTH} znaków.`,
    );

    expect(
      i18n.t('auth.validation.passwordMinLength', {
        min: AUTH_PASSWORD_MIN_LENGTH,
      }),
    ).toBe(`Hasło musi mieć co najmniej ${AUTH_PASSWORD_MIN_LENGTH} znaków.`);

    expect(
      i18n.t('auth.validation.passwordMaxLength', {
        max: AUTH_PASSWORD_MAX_LENGTH,
      }),
    ).toBe(`Hasło może mieć maksymalnie ${AUTH_PASSWORD_MAX_LENGTH} znaków.`);
  });
});
