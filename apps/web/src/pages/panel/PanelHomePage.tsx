import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { OutageStatusBadge } from '../../components/OutageCard';
import { useT } from '../../i18n';
import { formatLongDate, formatTimeRange } from '../../lib/format';
import { useUpcomingOutages } from '../../lib/queries';

/** Inicio del panel. El dashboard con indicadores llega en la Fase 6. */
export function PanelHomePage() {
  const t = useT();
  const { user } = useAuth();
  const outages = useUpcomingOutages(null);
  if (!user) return null;
  const items = outages.data?.items.slice(0, 5) ?? [];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('panel.greeting', { name: user.firstName })}</h1>
      <p className="text-lg text-slate-700">
        {t('panel.roleLabel', { role: t(`roles.${user.role}`) })}
      </p>
      <p className="text-lg">{t('panel.upcoming')}</p>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t('panel.upcomingOutages')}</h2>
        {items.length === 0 && <p>{t('panel.noUpcomingOutages')}</p>}
        <ul className="flex flex-col gap-2">
          {items.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-slate-200 p-3"
            >
              <span className="font-semibold">{o.sectorName}</span>
              <span>
                {formatLongDate(o.startsAt)} · {formatTimeRange(o.startsAt, o.endsAt)}
              </span>
              <OutageStatusBadge status={o.status} />
            </li>
          ))}
        </ul>
        <Link to="/panel/cortes" className="font-semibold text-agua-700 underline">
          {t('panel.nav.outages')} →
        </Link>
      </section>
    </div>
  );
}
