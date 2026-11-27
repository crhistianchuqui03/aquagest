import { useState } from 'react';
import { limaParts } from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { SupplyStatusCard } from '../../components/SupplyStatusCard';
import { SelectField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { useSectorDetail, useSectorOptions, useUpcomingOutages } from '../../lib/queries';

const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** Horario semanal de cualquier sector (por defecto, el del usuario). */
export function SchedulesPage() {
  const t = useT();
  const { user } = useAuth();
  const sectors = useSectorOptions();
  const [sectorId, setSectorId] = useState(user?.sectorId ?? '');
  const effectiveId = sectorId || sectors.data?.[0]?.id || '';
  const sector = useSectorDetail(effectiveId);
  const outages = useUpcomingOutages(effectiveId || null);
  const today = limaParts(new Date()).dayOfWeek;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold">{t('schedules.title')}</h1>
        <p className="mt-1 text-lg text-slate-700">{t('schedules.intro')}</p>
      </div>

      <SelectField
        label={t('schedules.sector')}
        value={effectiveId}
        onChange={(e) => setSectorId(e.target.value)}
      >
        {sectors.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>

      {sector.data && (
        <>
          <SupplyStatusCard
            sectorName={sector.data.name}
            schedules={sector.data.schedules}
            outages={outages.data?.items}
          />
          <table className="w-full border-collapse text-left text-lg">
            <caption className="sr-only">
              {t('schedules.title')} · {sector.data.name}
            </caption>
            <thead>
              <tr className="border-b-2 border-slate-300">
                <th scope="col" className="py-2">
                  {t('schedules.day')}
                </th>
                <th scope="col" className="py-2">
                  {t('schedules.turns')}
                </th>
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day) => {
                const turns = sector.data.schedules.filter((s) => s.dayOfWeek === day);
                const isToday = day === today;
                return (
                  <tr
                    key={day}
                    className={cx(
                      'border-b border-slate-200',
                      isToday && 'bg-agua-50 font-semibold',
                    )}
                    aria-current={isToday ? 'date' : undefined}
                  >
                    <th scope="row" className="py-3 pr-3 font-semibold">
                      {t(`days.${day}`)}
                      {isToday && (
                        <span className="ml-2 rounded bg-agua-700 px-2 py-0.5 text-sm text-white">
                          {t('schedules.todayBadge')}
                        </span>
                      )}
                    </th>
                    <td className="py-3">
                      {turns.length === 0
                        ? t('schedules.noTurns')
                        : turns.map((s) => `${s.startTime} – ${s.endTime}`).join(' · ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
