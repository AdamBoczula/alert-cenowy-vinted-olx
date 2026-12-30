import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { renderWithProviders } from '../../test/renderWithProviders';
import { GuestOnlyRoute, ProtectedRoute } from './routeGuards';

function renderGuardedRoutes(
  route: string,
  status: 'initializing' | 'authenticated' | 'unauthenticated',
) {
  return renderWithProviders(
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<div>Dashboard Content</div>} />
      </Route>
      <Route element={<GuestOnlyRoute />}>
        <Route path="/login" element={<div>Login Form</div>} />
        <Route path="/register" element={<div>Register Form</div>} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>,
    { route, auth: { status } },
  );
}

describe('routeGuards and NotFoundPage', () => {
  it('shows accessible loading screen while session is initializing on protected and guest routes', () => {
    renderGuardedRoutes('/', 'initializing');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sprawdzanie sesji...',
    );
    expect(screen.queryByText('Dashboard Content')).not.toBeInTheDocument();
    expect(screen.queryByText('Login Form')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected route to /login', () => {
    renderGuardedRoutes('/', 'unauthenticated');
    expect(screen.getByText('Login Form')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard Content')).not.toBeInTheDocument();
  });

  it('renders protected route content for authenticated users', () => {
    renderGuardedRoutes('/', 'authenticated');
    expect(screen.getByText('Dashboard Content')).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login and /register to /', () => {
    const { unmount } = renderGuardedRoutes('/login', 'authenticated');
    expect(screen.getByText('Dashboard Content')).toBeInTheDocument();
    unmount();

    renderGuardedRoutes('/register', 'authenticated');
    expect(screen.getByText('Dashboard Content')).toBeInTheDocument();
  });

  it('renders guest routes for unauthenticated users', () => {
    renderGuardedRoutes('/register', 'unauthenticated');
    expect(screen.getByText('Register Form')).toBeInTheDocument();
  });

  it('renders Polish 404 page with context-aware back link', () => {
    const { unmount } = renderGuardedRoutes('/nie-istnieje', 'unauthenticated');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Nie znaleziono strony' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Przejdź do logowania' }),
    ).toHaveAttribute('href', '/login');
    unmount();

    renderGuardedRoutes('/nie-istnieje', 'authenticated');
    expect(
      screen.getByRole('link', { name: 'Wróć do panelu głównego' }),
    ).toHaveAttribute('href', '/');
  });
});
