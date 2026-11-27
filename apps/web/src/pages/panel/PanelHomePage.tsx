import { useAuth } from '../../auth/AuthProvider';
import { useT } from '../../i18n';

/** Inicio del panel. El dashboard con indicadores llega en la Fase 6. */
export function PanelHomePage() {
  const t = useT();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <h1 className="text-3xl font-bold">{t('panel.greeting', { name: user.firstName })}</h1>
      <p className="text-lg text-slate-700">
        {t('panel.roleLabel', { role: t(`roles.${user.role}`) })}
      </p>
      <p className="text-lg">{t('panel.upcoming')}</p>
    </div>
  );
}
