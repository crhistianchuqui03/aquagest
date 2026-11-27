import { useQuery } from '@tanstack/react-query';
import type { SectorOption } from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';

const FEATURES = ['schedules', 'outages', 'report', 'claims', 'meter'] as const;

/** Inicio de la app ciudadana. Las funciones se habilitan en las fases 2 a 5. */
export function CitizenHomePage() {
  const t = useT();
  const { user } = useAuth();
  const sectors = useQuery({
    queryKey: ['sectors', 'options'],
    queryFn: () => apiFetch<SectorOption[]>('/sectors/options'),
    staleTime: 10 * 60_000,
    enabled: Boolean(user?.sectorId),
  });
  const sector = sectors.data?.find((s) => s.id === user?.sectorId);

  if (!user) return null;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold">{t('citizen.greeting', { name: user.firstName })}</h1>
        <p className="mt-1 text-lg text-slate-700">{t('citizen.intro')}</p>
      </div>

      <section className="rounded-xl border-2 border-agua-600 bg-agua-50 p-4">
        <h2 className="font-semibold text-agua-900">{t('citizen.mySector')}</h2>
        <p className="text-xl">
          {user.sectorId ? (sector?.name ?? t('common.loading')) : t('citizen.noSector')}
        </p>
      </section>

      <ul className="grid grid-cols-1 gap-3">
        {FEATURES.map((key) => (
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
