import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { LoginDto } from './login.dto';
import { RegisterDto } from './register.dto';

describe('Auth DTOs', () => {
  describe('RegisterDto', () => {
    it('normalizes email and preserves spaces in password', async () => {
      const dto = plainToInstance(RegisterDto, {
        email: '  Jan.Kowalski@EXAMPLE.com  ',
        password: '  pass with spaces  ',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.email).toBe('jan.kowalski@example.com');
      expect(dto.password).toBe('  pass with spaces  ');
    });

    it('rejects invalid email, overly long email, short/long/empty/non-string passwords', async () => {
      const tooLongEmail = `${'a'.repeat(AUTH_EMAIL_MAX_LENGTH)}@example.com`;
      const invalidCases: Record<string, unknown>[] = [
        { email: 'not-an-email', password: 'Password123' },
        { email: '', password: 'Password123' },
        { email: 123, password: 'Password123' },
        { email: tooLongEmail, password: 'Password123' },
        {
          email: 'jan@example.com',
          password: 'a'.repeat(AUTH_PASSWORD_MIN_LENGTH - 1),
        },
        {
          email: 'jan@example.com',
          password: 'a'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1),
        },
        { email: 'jan@example.com', password: '' },
        { email: 'jan@example.com', password: 12345678 },
        { email: 'jan@example.com' },
      ];

      for (const payload of invalidCases) {
        const dto = plainToInstance(RegisterDto, payload);
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });

  describe('LoginDto', () => {
    it('normalizes email and allows passwords shorter than registration minimum', async () => {
      const dto = plainToInstance(LoginDto, {
        email: '  JAN@Example.COM ',
        password: ' a ',
      });

      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.email).toBe('jan@example.com');
      expect(dto.password).toBe(' a ');
    });

    it('rejects invalid email, empty/missing/non-string/overlong password', async () => {
      const invalidCases: Record<string, unknown>[] = [
        { email: 'bad-email', password: 'secret' },
        { email: 'jan@example.com', password: '' },
        { email: 'jan@example.com', password: 12345678 },
        {
          email: 'jan@example.com',
          password: 'x'.repeat(AUTH_PASSWORD_MAX_LENGTH + 1),
        },
        { email: 'jan@example.com' },
        { password: 'secret' },
      ];

      for (const payload of invalidCases) {
        const dto = plainToInstance(LoginDto, payload);
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);
      }
    });
  });
});
