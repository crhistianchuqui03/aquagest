import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useT } from '../i18n';
import { Button, cx } from './ui';

function SkipLink() {
  const t = useT();
  return (
    <a
      href="#contenido"
      className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-3"
    >
      {t('app.skipToContent')}
    </a>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const t = useT();
  return (
    <Button
      variant="secondary"
      className="px-3 py-2 text-base"
      onClick={() => void logout().finally(() => navigate('/login', { replace: true }))}
    >
      {t('auth.logout')}
    </Button>
  );
}

/** Layout móvil de la app ciudadana. */
export function CitizenLayout() {
  const t = useT();
  return (
    <div className="min-h-screen bg-white">
      <SkipLink />
      <header className="flex items-center justify-between gap-3 bg-agua-900 px-4 py-3 text-white">
        <span className="text-2xl font-bold">{t('app.name')}</span>
        <LogoutButton />
      </header>
      <main id="contenido" className="mx-auto max-w-xl p-4">
        <Outlet />
      </main>
    </div>
  );
}

/** Layout de escritorio del panel de operaciones. */
export function PanelLayout() {
  const { user } = useAuth();
  const t = useT();
  const links = [
    { to: '/panel', label: t('panel.nav.home'), end: true, visible: true },
    {
      to: '/panel/usuarios',
      label: t('panel.nav.users'),
      end: false,
      visible: user?.role === 'ADMIN',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <SkipLink />
      <aside className="bg-agua-900 text-white md:w-60 md:shrink-0">
        <div className="p-4">
          <p className="text-2xl font-bold">{t('app.name')}</p>
          <p className="text-sm text-agua-50">{t('panel.title')}</p>
        </div>
        <nav aria-label={t('panel.title')} className="flex gap-1 px-2 pb-3 md:flex-col">
          {links
            .filter((l) => l.visible)
            .map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cx(
                    'rounded px-3 py-2 font-semibold',
                    isActive ? 'bg-white text-agua-900' : 'hover:bg-agua-700',
                  )
                }
              >
                {l.label}
              </NavLink>
            ))}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="flex items-center justify-end gap-4 border-b-2 border-slate-200 px-6 py-3">
          {user && (
            <span className="text-base text-slate-700">
              {user.firstName} {user.lastName} · {t(`roles.${user.role}`)}
            </span>
          )}
          <LogoutButton />
        </header>
        <main id="contenido" className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
