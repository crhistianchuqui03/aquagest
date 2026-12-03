import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { SectorPicker } from '../../components/SectorPicker';
import { SupplyStatusCard } from '../../components/SupplyStatusCard';
import { Button } from '../../components/ui';
import { useT } from '../../i18n';
import { formatLongDate, formatTimeRange } from '../../lib/format';
import { useSectorDetail, useUpcomingOutages } from '../../lib/queries';

/** Funciones que se habilitan en las fases 3 a 5. */
const COMING_SOON = ['meter'] as const;

const QUICK_LINKS = [
  { to: '/app/reportar', key: 'citizen.features.report', primary: true },
  { to: '/app/mis-reportes', key: 'citizen.myReports', primary: false },
  { to: '/app/incidencias', key: 'citizen.incidentsMap', primary: false },
  { to: '/app/horarios', key: 'citizen.schedulesLink', primary: false },
] as const;

export function CitizenHomePage() {
  const t = useT();
  const { user } = useAuth();
  const [changing, setChanging] = useState(false);
  const sector = useSectorDetail(user?.sectorId);
  const outages = useUpcomingOutages(user?.sectorId);

  if (!user) return null;
  const next = outages.data?.items.find((o) => o.status === 'PROGRAMADO');

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold">{t('citizen.greeting', { name: user.firstName })}</h1>
        <p className="mt-1 text-lg text-slate-700">{t('citizen.intro')}</p>
      </div>

      {!user.sectorId || changing ? (
        <section className="rounded-xl border-2 border-agua-600 p-4">
          <h2 className="mb-3 text-lg font-semibold">
            {user.sectorId ? t('citizen.changeSector') : t('citizen.chooseSector')}
          </h2>
          <SectorPicker onDone={() => setChanging(false)} />
        </section>
      ) : (
        <>
          {sector.data && (
            <SupplyStatusCard
              sectorName={sector.data.name}
              schedules={sector.data.schedules}
              outages={outages.data?.items}
            />
          )}

          {next && (
            <section role="alert" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-4">
              <h2 className="font-semibold text-amber-900">
                {next.isEmergency ? t('citizen.emergencyOutage') : t('citizen.upcomingOutage')}
              </h2>
              <p className="mt-1 text-xl font-bold">{formatLongDate(next.startsAt)}</p>
              <p className="text-lg">{formatTimeRange(next.startsAt, next.endsAt)}</p>
              <Link
                to="/app/cortes"
                className="mt-2 inline-block font-semibold text-agua-700 underline"
              >
                {t('citizen.seeOutages')}
              </Link>
            </section>
          )}

          <Button variant="secondary" onClick={() => setChanging(true)}>
            {t('citizen.changeSector')}
          </Button>
        </>
      )}

      <nav aria-label={t('citizen.features.report')} className="grid grid-cols-1 gap-3">
        {QUICK_LINKS.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className={
              link.primary
                ? 'rounded-xl bg-agua-700 p-4 text-lg font-bold text-white'
                : 'rounded-xl border-2 border-agua-700 p-4 text-lg font-bold text-agua-900'
            }
          >
            {t(link.key)}
          </Link>
        ))}
      </nav>

      <ul className="grid grid-cols-1 gap-3">
        {COMING_SOON.map((key) => (
          <li
            key={key}
            className="flex items-center justify-between rounded-xl border-2 border-slate-300 p-4"
          >
            <span className="text-lg font-semibold">{t(`citizen.features.${key}`)}</span>
            <span className="rounded bg-slate-200 px-2 py-1 text-sm font-semibold text-slate-800">
              {t('common.comingSoon')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
