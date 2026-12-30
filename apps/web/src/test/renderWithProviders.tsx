import { type ReactNode } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { createQueryClient } from '../app/queryClient';
import {
  AuthContext,
  type AuthContextValue,
} from '../features/auth/authContext';

export interface RenderWithProvidersOptions extends Omit<
  RenderOptions,
  'wrapper'
> {
  route?: string;
  queryClient?: QueryClient;
  auth?: Partial<AuthContextValue>;
}

export function createMockAuthValue(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    status: 'unauthenticated',
    user: null,
    accessToken: null,
    bootstrapWarning: false,
    isLoggingOut: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

export function renderWithProviders(
  ui: ReactNode,
  options: RenderWithProvidersOptions = {},
) {
  const {
    route = '/',
    queryClient = createQueryClient(),
    auth,
    ...renderOptions
  } = options;

  const authValue = createMockAuthValue(auth);

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
  }

  return {
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
    queryClient,
    authValue,
  };
}
