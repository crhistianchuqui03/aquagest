import { useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { OutageCard } from '../../components/OutageCard';
import { SectorMap } from '../../components/SectorMap';
import { cx } from '../../components/ui';
import { useT } from '../../i18n';
import { useSectorsGeo, useUpcomingOutages } from '../../lib/queries';

/** Lista y mapa de cortes próximos o en curso. */
export function OutagesPage() {
  const t = useT();
  const { user } = useAuth();
  const [onlyMine, setOnlyMine] = useState(Boolean(user?.sectorId));
  const outages = useUpcomingOutages(onlyMine ? user?.sectorId : null);
  const allOutages = useUpcomingOutages(null);
  const geo = useSectorsGeo();

  const alertIds = useMemo(
    () => new Set((allOutages.data?.items ?? []).map((o) => o.sectorId)),
    [allOutages.data],
  );

  const tab = (active: boolean) =>
    cx(
      'flex-1 rounded-lg px-3 py-2 text-lg font-semibold',
      active ? 'bg-agua-700 text-white' : 'border-2 border-agua-700 text-agua-900',
    );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold">{t('outages.title')}</h1>
        <p className="mt-1 text-lg text-slate-700">{t('outages.intro')}</p>
      </div>

      {user?.sectorId && (
        <div className="flex gap-2" role="group" aria-label={t('outages.title')}>
          <button
            type="button"
            className={tab(onlyMine)}
            aria-pressed={onlyMine}
            onClick={() => setOnlyMine(true)}
          >
            {t('outages.mySector')}
          </button>
          <button
            type="button"
            className={tab(!onlyMine)}
            aria-pressed={!onlyMine}
            onClick={() => setOnlyMine(false)}
          >
            {t('outages.allSectors')}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {outages.data?.items.length === 0 && <p className="text-lg">{t('outages.empty')}</p>}
        {outages.data?.items.map((o) => <OutageCard key={o.id} outage={o} />)}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t('outages.mapTitle')}</h2>
        <p className="text-base text-slate-700">{t('outages.mapLegend')}</p>
        <SectorMap
          sectors={geo.data}
          highlightId={user?.sectorId}
          alertIds={alertIds}
          label={t('outages.mapTitle')}
        />
      </section>
    </div>
  );
}
