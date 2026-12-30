import type { AuthResponse } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, createNetworkError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import { RegisterPage } from './RegisterPage';

function renderRegister(authOverrides = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<div>Login Destination</div>} />
      <Route path="/" element={<div>Dashboard Destination</div>} />
    </Routes>,
    { route: '/register', auth: authOverrides },
  );
}

describe('RegisterPage', () => {
  it('submits RegisterRequest without confirmPassword and navigates to /', async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn().mockResolvedValue({
      user: {
        id: 'u-1',
        email: 'nowy@example.com',
        createdAt: '2026-01-01T10:00:00.000Z',
      },
      accessToken: 'jwt',
    } satisfies AuthResponse);

    renderRegister({ register: registerMock });

    await user.type(
      screen.getByLabelText('Adres e-mail'),
      '  Nowy@Example.COM  ',
    );
    await user.type(screen.getByLabelText('Hasło'), 'password123');
    await user.type(screen.getByLabelText('Potwierdź hasło'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledTimes(1);
    });

    const submittedPayload = registerMock.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(submittedPayload).toEqual({
      email: 'nowy@example.com',
      password: 'password123',
    });
    expect('confirmPassword' in submittedPayload).toBe(false);
    expect(screen.getByText('Dashboard Destination')).toBeInTheDocument();
  });

  it('validates email, password length, and matching confirmation before submit', async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn();

    renderRegister({ register: registerMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'bad-email');
    await user.type(screen.getByLabelText('Hasło'), 'short');
    await user.type(screen.getByLabelText('Potwierdź hasło'), 'different');
    await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

    expect(registerMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert')).toHaveLength(3);
  });

  it('shows Polish message on 409 Conflict', async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn().mockRejectedValue(
      new ApiError({
        statusCode: 409,
        messages: ['Email is already registered'],
        error: 'Conflict',
      }),
    );

    renderRegister({ register: registerMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'password123');
    await user.type(screen.getByLabelText('Potwierdź hasło'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Konto z podanym adresem e-mail już istnieje.',
    );
  });

  it('shows Polish validation messages for 400 Bad Request', async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn().mockRejectedValue(
      new ApiError({
        statusCode: 400,
        messages: ['password must be longer than or equal to 8 characters'],
        error: 'Bad Request',
      }),
    );

    renderRegister({ register: registerMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'password123');
    await user.type(screen.getByLabelText('Potwierdź hasło'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hasło jest zbyt krótkie.',
    );
  });

  it('handles network error and blocks double submit', async () => {
    const user = userEvent.setup();
    let rejectRegister!: (error: Error) => void;
    const registerMock = vi.fn(
      () =>
        new Promise<AuthResponse>((_, reject) => {
          rejectRegister = reject;
        }),
    );

    renderRegister({ register: registerMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'password123');
    await user.type(screen.getByLabelText('Potwierdź hasło'), 'password123');
    const submitButton = screen.getByRole('button', { name: 'Utwórz konto' });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    await user.click(submitButton);
    expect(registerMock).toHaveBeenCalledTimes(1);

    rejectRegister(createNetworkError());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nie udało się połączyć z serwerem.',
    );
    expect(submitButton).toBeEnabled();
  });

  it('navigates to /login via link', async () => {
    const user = userEvent.setup();
    renderRegister();

    await user.click(screen.getByRole('link', { name: 'Zaloguj się' }));
    expect(screen.getByText('Login Destination')).toBeInTheDocument();
  });
});
