import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiClient } from '../api/client';
import type { AuthResponse, AuthUser } from '../types/api';
import { AuthContext, type AuthActionResult } from './authContextDef';
import { TOKEN_STORAGE_KEY } from './tokenStorage';

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  const [token, setToken] = useState<string | null>(initialToken);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialToken));
  const [sessionError, setSessionError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const sessionGenerationRef = useRef(0);
  const tokenRef = useRef<string | null>(initialToken);
  const userRef = useRef<AuthUser | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const updateToken = useCallback((nextToken: string | null) => {
    tokenRef.current = nextToken;
    setToken(nextToken);
  }, []);

  const updateUser = useCallback((nextUser: AuthUser | null) => {
    userRef.current = nextUser;
    setUser(nextUser);
  }, []);

  const restoreSession = useCallback(async () => {
    const generation = ++sessionGenerationRef.current;
    const capturedToken = localStorage.getItem(TOKEN_STORAGE_KEY);

    const isCurrentAttempt = () =>
      mountedRef.current &&
      generation === sessionGenerationRef.current &&
      localStorage.getItem(TOKEN_STORAGE_KEY) === capturedToken;

    if (!capturedToken) {
      if (mountedRef.current && generation === sessionGenerationRef.current) {
        updateToken(null);
        updateUser(null);
        setSessionError(null);
        setIsLoading(false);
      }
      return;
    }

    if (mountedRef.current) {
      updateToken(capturedToken);
      setIsLoading(true);
      setSessionError(null);
    }

    try {
      const profile = await apiClient.getMe();
      if (!isCurrentAttempt()) return;
      updateUser(profile);
      setSessionError(null);
    } catch (err) {
      if (!isCurrentAttempt()) return;
      const isInvalidOrDeletedSession =
        err instanceof ApiError && (err.status === 401 || err.status === 404);
      if (isInvalidOrDeletedSession) {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        updateToken(null);
        updateUser(null);
        setSessionError(null);
      } else {
        updateUser(null);
        setSessionError(
          'Unable to verify your session right now. Please check your connection and retry.',
        );
      }
    } finally {
      if (mountedRef.current && generation === sessionGenerationRef.current) {
        setIsLoading(false);
      }
    }
  }, [updateToken, updateUser]);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const persistSession = useCallback(
    (auth: AuthResponse, expectedGeneration: number): AuthActionResult => {
      if (!mountedRef.current || expectedGeneration !== sessionGenerationRef.current) {
        return { status: 'superseded' };
      }
      localStorage.setItem(TOKEN_STORAGE_KEY, auth.accessToken);
      updateToken(auth.accessToken);
      updateUser(auth.user);
      setSessionError(null);
      setIsLoading(false);
      return { status: 'authenticated', user: auth.user };
    },
    [updateToken, updateUser],
  );

  const executeAuthAction = useCallback(
    async (request: () => Promise<AuthResponse>): Promise<AuthActionResult> => {
      const generation = ++sessionGenerationRef.current;
      try {
        const res = await request();
        return persistSession(res, generation);
      } catch (err) {
        if (!mountedRef.current || generation !== sessionGenerationRef.current) {
          return { status: 'superseded' };
        }
        setIsLoading(false);
        if (tokenRef.current && !userRef.current) {
          setSessionError(
            'Unable to verify your previous session right now. Retry session check or log in again.',
          );
        }
        throw err;
      }
    },
    [persistSession],
  );

  const login = useCallback(
    (email: string, password: string) =>
      executeAuthAction(() => apiClient.login({ email, password })),
    [executeAuthAction],
  );

  const register = useCallback(
    (name: string, email: string, password: string) =>
      executeAuthAction(() => apiClient.register({ name, email, password })),
    [executeAuthAction],
  );

  const logout = useCallback(() => {
    sessionGenerationRef.current += 1;
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    updateToken(null);
    updateUser(null);
    setSessionError(null);
    setIsLoading(false);
  }, [updateToken, updateUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        sessionError,
        retrySession: restoreSession,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
