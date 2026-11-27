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
import { disablePush, pushSupported } from '../lib/push';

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
  updateProfile: (input: { sectorId?: string | null; phone?: string }) => Promise<AuthUser>;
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
      // En un celular compartido, este dispositivo deja de recibir los avisos de la cuenta.
      if (pushSupported()) await disablePush().catch(() => undefined);
      await apiFetch<void>('/auth/logout', { method: 'POST' });
    } finally {
      applySession(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const updateProfile = useCallback(async (input: { sectorId?: string | null; phone?: string }) => {
    const updated = await apiFetch<AuthUser>('/auth/me', { method: 'PATCH', body: input });
    setUser(updated);
    return updated;
  }, []);

  const value = useMemo(
    () => ({ status, user, login, register, logout, updateProfile }),
    [status, user, login, register, logout, updateProfile],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return value;
}
