import type { ApiErrorResponse } from './api-error';

describe('ApiErrorResponse contract', () => {
  it('accepts a single string message with optional error name', () => {
    const conflict: ApiErrorResponse = {
      statusCode: 409,
      message: 'Email is already registered',
      error: 'Conflict',
    };

    expect(conflict.statusCode).toBe(409);
    expect(conflict.message).toBe('Email is already registered');
    expect(conflict.error).toBe('Conflict');
  });

  it('accepts an array of validation messages', () => {
    const badRequest: ApiErrorResponse = {
      statusCode: 400,
      message: [
        'email must be an email',
        'password must be longer than or equal to 8 characters',
      ],
      error: 'Bad Request',
    };

    expect(badRequest.statusCode).toBe(400);
    expect(Array.isArray(badRequest.message)).toBe(true);
    expect(badRequest.message).toHaveLength(2);
  });

  it('allows omitting the optional error field', () => {
    const minimal: ApiErrorResponse = {
      statusCode: 500,
      message: 'Internal server error',
    };

    expect(minimal.statusCode).toBe(500);
    expect(minimal.error).toBeUndefined();
  });
});
