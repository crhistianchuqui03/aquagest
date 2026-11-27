import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isStaffRole, type RoleName } from '@aquagest/shared';
import { useT } from '../i18n';
import { useAuth } from './AuthProvider';

/** Pantalla de inicio según el rol: ciudadanos a la app, personal al panel. */
export const homeFor = (role: RoleName): string => (isStaffRole(role) ? '/panel' : '/app');

export function FullPageMessage({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center p-6 text-lg">
      {children}
    </div>
  );
}

/** Exige sesión y, opcionalmente, uno de los roles indicados. */
export function ProtectedRoute({
  roles,
  children,
}: {
  roles?: readonly RoleName[];
  children: ReactNode;
}) {
  const { status, user } = useAuth();
  const location = useLocation();
  const t = useT();

  if (status === 'loading') return <FullPageMessage>{t('auth.sessionCheck')}</FullPageMessage>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}

/** Páginas solo para visitantes (login, registro): con sesión se va al inicio. */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const t = useT();

  if (status === 'loading') return <FullPageMessage>{t('auth.sessionCheck')}</FullPageMessage>;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}
