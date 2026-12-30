import type { AuthResponse } from '@alert-cenowy/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, createNetworkError } from '../../lib/api/apiError';
import { renderWithProviders } from '../../test/renderWithProviders';
import { LoginPage } from './LoginPage';

function renderLogin(authOverrides = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<div>Register Destination</div>} />
      <Route path="/" element={<div>Dashboard Destination</div>} />
    </Routes>,
    { route: '/login', auth: authOverrides },
  );
}

describe('LoginPage', () => {
  it('submits normalized email with untouched password and navigates to /', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockResolvedValue({
      user: {
        id: 'u-1',
        email: 'jan@example.com',
        createdAt: '2026-01-01T10:00:00.000Z',
      },
      accessToken: 'jwt',
    } satisfies AuthResponse);

    renderLogin({ login: loginMock });

    await user.type(
      screen.getByLabelText('Adres e-mail'),
      '  JAN@Example.com  ',
    );
    await user.type(screen.getByLabelText('Hasło'), ' short ');
    await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledWith({
        email: 'jan@example.com',
        password: ' short ',
      });
    });
    expect(screen.getByText('Dashboard Destination')).toBeInTheDocument();
  });

  it('shows client-side validation errors without calling login API', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn();

    renderLogin({ login: loginMock });

    await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(loginMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Adres e-mail')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText('Hasło')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('shows generic Polish message for 401 Unauthorized', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockRejectedValue(
      new ApiError({
        statusCode: 401,
        messages: ['Invalid credentials'],
        error: 'Unauthorized',
      }),
    );

    renderLogin({ login: loginMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'wrongpass');
    await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nieprawidłowy adres e-mail lub hasło.',
    );
  });

  it('shows mapped Polish validation messages for 400 array response', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockRejectedValue(
      new ApiError({
        statusCode: 400,
        messages: ['email must be an email', 'password should not be empty'],
        error: 'Bad Request',
      }),
    );

    renderLogin({ login: loginMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Podaj poprawny adres e-mail.');
    expect(alert).toHaveTextContent('Hasło jest wymagane.');
  });

  it('shows safe message for network error and disables button while submitting', async () => {
    const user = userEvent.setup();
    let rejectLogin!: (error: Error) => void;
    const loginMock = vi.fn(
      () =>
        new Promise<AuthResponse>((_, reject) => {
          rejectLogin = reject;
        }),
    );

    renderLogin({ login: loginMock });

    await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
    await user.type(screen.getByLabelText('Hasło'), 'secret');
    const submitButton = screen.getByRole('button', { name: 'Zaloguj się' });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    await user.click(submitButton);
    expect(loginMock).toHaveBeenCalledTimes(1);

    rejectLogin(createNetworkError());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nie udało się połączyć z serwerem.',
    );
    expect(submitButton).toBeEnabled();
  });

  it('shows subtle bootstrap warning and navigates to /register', async () => {
    const user = userEvent.setup();
    renderLogin({ bootstrapWarning: true });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nie udało się sprawdzić aktywnej sesji.',
    );

    await user.click(screen.getByRole('link', { name: 'Zarejestruj się' }));
    expect(screen.getByText('Register Destination')).toBeInTheDocument();
  });
});
