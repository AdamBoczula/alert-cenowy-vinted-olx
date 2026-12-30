import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { describe, expect, it } from 'vitest';
import {
  normalizeEmail,
  validateLoginForm,
  validateRegisterForm,
} from './validation';

describe('auth validation', () => {
  describe('normalizeEmail', () => {
    it('trims whitespace and lowercases email', () => {
      expect(normalizeEmail('  JAN.Kowalski@Example.COM  ')).toBe(
        'jan.kowalski@example.com',
      );
    });
  });

  describe('validateLoginForm', () => {
    it('accepts valid email and short non-empty password (no min 8 rule on login)', () => {
      const errors = validateLoginForm({
        email: 'jan@example.com',
        password: 'a',
      });
      expect(errors).toEqual({});
    });

    it('preserves spaces in password (does not trim)', () => {
      expect(
        validateLoginForm({
          email: 'jan@example.com',
          password: '   ',
        }),
      ).toEqual({});
    });

    it('rejects empty fields, invalid email, email > 254, and password > 128', () => {
      const emptyErrors = validateLoginForm({ email: '', password: '' });
      expect(emptyErrors.email).toBeDefined();
      expect(emptyErrors.password).toBeDefined();

      expect(
        validateLoginForm({
          email: 'invalid-email',
          password: 'secret',
        }).email,
      ).toBeDefined();

      const tooLongEmail = `${'a'.repeat(AUTH_EMAIL_MAX_LENGTH)}@example.com`;
      expect(
        validateLoginForm({ email: tooLongEmail, password: 'secret' }).email,
      ).toBeDefined();

      const tooLongPassword = 'x'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1);
      expect(
        validateLoginForm({
          email: 'jan@example.com',
          password: tooLongPassword,
        }).password,
      ).toBeDefined();
    });

    it('accepts exact email max length and password max length boundaries', () => {
      const domain = '@a.co';
      const maxEmail = `${'a'.repeat(AUTH_EMAIL_MAX_LENGTH - domain.length)}${domain}`;
      const maxPassword = 'x'.repeat(AUTH_PASSWORD_MAX_LENGTH);

      expect(
        validateLoginForm({ email: maxEmail, password: maxPassword }),
      ).toEqual({});
    });
  });

  describe('validateRegisterForm', () => {
    it('accepts valid password at min and max boundaries with matching confirmation', () => {
      const minPassword = 'x'.repeat(AUTH_PASSWORD_MIN_LENGTH);
      const maxPassword = 'x'.repeat(AUTH_PASSWORD_MAX_LENGTH);

      expect(
        validateRegisterForm({
          email: 'jan@example.com',
          password: minPassword,
          confirmPassword: minPassword,
        }),
      ).toEqual({});

      expect(
        validateRegisterForm({
          email: 'jan@example.com',
          password: maxPassword,
          confirmPassword: maxPassword,
        }),
      ).toEqual({});
    });

    it('does not trim password when checking min length or equality', () => {
      const paddedPassword = ` ${'a'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1)}`;
      expect(
        validateRegisterForm({
          email: 'jan@example.com',
          password: paddedPassword,
          confirmPassword: paddedPassword,
        }),
      ).toEqual({});

      expect(
        validateRegisterForm({
          email: 'jan@example.com',
          password: 'password123',
          confirmPassword: ' password123',
        }).confirmPassword,
      ).toBeDefined();
    });

    it('rejects too short/long password, mismatched confirmation, and invalid email', () => {
      const invalidErrors = validateRegisterForm({
        email: 'bad',
        password: 'a'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1),
        confirmPassword: 'other',
      });
      expect(invalidErrors.email).toBeDefined();
      expect(invalidErrors.password).toBeDefined();
      expect(invalidErrors.confirmPassword).toBeDefined();

      const tooLong = 'a'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1);
      expect(
        validateRegisterForm({
          email: 'jan@example.com',
          password: tooLong,
          confirmPassword: tooLong,
        }).password,
      ).toBeDefined();
    });
  });
});
