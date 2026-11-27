import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthSession, AuthUser } from '@aquagest/shared';
import {
  apiFetch,
  applySession,
  hasStoredSession,
  refreshSession,
  setSessionListener,
} from '../lib/api';

export interface RegisterInput {
  dni: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
  supplyNumber?: string;
  sectorId?: string;
  acceptPrivacyPolicy: boolean;
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    setSessionListener((session) => {
      setUser(session?.user ?? null);
      setStatus(session ? 'authenticated' : 'anonymous');
    });

    // Al abrir la app se restaura la sesión desde la cookie httpOnly.
    if (hasStoredSession()) void refreshSession().then((s) => !s && setStatus('anonymous'));
    else setStatus('anonymous');

    return () => setSessionListener(() => undefined);
  }, []);

  const startSession = useCallback((session: AuthSession) => {
    applySession(session);
    return session.user;
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) =>
      startSession(
        await apiFetch<AuthSession>('/auth/login', {
          method: 'POST',
          body: { identifier, password },
        }),
      ),
    [startSession],
  );

  const register = useCallback(
    async (input: RegisterInput) =>
      startSession(await apiFetch<AuthSession>('/auth/register', { method: 'POST', body: input })),
    [startSession],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>('/auth/logout', { method: 'POST' });
    } finally {
      applySession(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return value;
}
