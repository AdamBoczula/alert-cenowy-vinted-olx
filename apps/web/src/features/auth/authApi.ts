import type {
  AuthResponse,
  AuthUser,
  LoginRequest,
  RegisterRequest,
} from '@alert-cenowy/shared';
import { apiClient, type ApiClient } from '../../lib/api/apiClient';

export function registerUser(
  payload: RegisterRequest,
  client: ApiClient = apiClient,
): Promise<AuthResponse> {
  return client.post<AuthResponse>('/api/auth/register', payload, {
    skipAuth: true,
  });
}

export function loginUser(
  payload: LoginRequest,
  client: ApiClient = apiClient,
): Promise<AuthResponse> {
  return client.post<AuthResponse>('/api/auth/login', payload, {
    skipAuth: true,
  });
}

export function logoutUser(client: ApiClient = apiClient): Promise<void> {
  return client.post<void>('/api/auth/logout', undefined, {
    skipAuth: true,
  });
}

export function getCurrentUser(
  client: ApiClient = apiClient,
): Promise<AuthUser> {
  return client.get<AuthUser>('/api/auth/me');
}
