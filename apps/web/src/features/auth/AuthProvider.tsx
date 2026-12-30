import type {
  AuthResponse,
  AuthUser,
  LoginRequest,
  RegisterRequest,
} from '@alert-cenowy/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  apiClient as defaultApiClient,
  type ApiClient,
} from '../../lib/api/apiClient';
import { ApiError, SessionStaleError } from '../../lib/api/apiError';
import { loginUser, logoutUser, registerUser } from './authApi';
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
} from './authContext';

export interface AuthProviderProps {
  children: ReactNode;
  client?: ApiClient;
}

export function AuthProvider({
  children,
  client = defaultApiClient,
}: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('initializing');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [bootstrapWarning, setBootstrapWarning] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const accessTokenRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  const applySession = useCallback(
    (session: AuthResponse) => {
      const previousUserId = userIdRef.current;
      if (previousUserId !== null && previousUserId !== session.user.id) {
        queryClient.clear();
      }

      accessTokenRef.current = session.accessToken;
      userIdRef.current = session.user.id;
      setUser(session.user);
      setAccessToken(session.accessToken);
      setBootstrapWarning(false);
      setStatus('authenticated');
    },
    [queryClient],
  );

  const clearSession = useCallback(() => {
    accessTokenRef.current = null;
    userIdRef.current = null;
    queryClient.clear();
    setUser(null);
    setAccessToken(null);
    setStatus('unauthenticated');
  }, [queryClient]);

  useEffect(() => {
    let cancelled = false;

    client.setAuthBridge({
      getAccessToken: () => accessTokenRef.current,
      onSessionRefreshed: applySession,
      onSessionExpired: clearSession,
    });

    void client
      .refreshSession({ notifyOnFailure: false })
      .then(() => {
        // Session state is updated by onSessionRefreshed inside apiClient.
      })
      .catch((error: unknown) => {
        if (cancelled || error instanceof SessionStaleError) {
          return;
        }

        clearSession();
        if (error instanceof ApiError && error.statusCode === 401) {
          setBootstrapWarning(false);
        } else {
          setBootstrapWarning(true);
        }
      });

    return () => {
      cancelled = true;
      client.setAuthBridge(null);
    };
  }, [client, applySession, clearSession]);

  const login = useCallback(
    async (payload: LoginRequest): Promise<AuthResponse> => {
      client.advanceSessionEpoch();
      const session = await loginUser(payload, client);
      applySession(session);
      return session;
    },
    [client, applySession],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<AuthResponse> => {
      client.advanceSessionEpoch();
      const session = await registerUser(payload, client);
      applySession(session);
      return session;
    },
    [client, applySession],
  );

  const logout = useCallback(async (): Promise<void> => {
    setIsLoggingOut(true);
    client.advanceSessionEpoch();
    try {
      await logoutUser(client);
    } catch {
      // Fail-safe logout: clear local session and cache even if server logout fails.
    } finally {
      clearSession();
      setBootstrapWarning(false);
      setIsLoggingOut(false);
    }
  }, [client, clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      bootstrapWarning,
      isLoggingOut,
      login,
      register,
      logout,
    }),
    [
      status,
      user,
      accessToken,
      bootstrapWarning,
      isLoggingOut,
      login,
      register,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
