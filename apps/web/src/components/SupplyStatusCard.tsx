import { getSupplyStatus, limaParts, type Outage, type ScheduleItem } from '@aquagest/shared';
import { useT } from '../i18n';
import { formatShortDate } from '../lib/format';
import { cx } from './ui';

interface SupplyStatusCardProps {
  sectorName: string;
  schedules: ScheduleItem[];
  /** Cortes próximos o en curso del sector. */
  outages?: Outage[];
  now?: Date;
}

/** Tarjeta grande "¿hay agua ahora?" para la pantalla principal. */
export function SupplyStatusCard({
  sectorName,
  schedules,
  outages = [],
  now = new Date(),
}: SupplyStatusCardProps) {
  const t = useT();
  const active = outages.find(
    (o) => new Date(o.startsAt) <= now && now < new Date(o.endsAt) && o.status !== 'CANCELADO',
  );

  let message: string;
  let tone: 'ok' | 'wait' | 'alert';
  if (active) {
    const end = limaParts(new Date(active.endsAt));
    const sameDay = end.dateKey === limaParts(now).dateKey;
    message = sameDay
      ? t('supply.outageNow', { until: end.time })
      : t('supply.outageNowDay', { date: `${formatShortDate(active.endsAt)} ${end.time}` });
    tone = 'alert';
  } else {
    const status = getSupplyStatus(schedules, now);
    switch (status.state) {
      case 'WITH_WATER':
        message = t('supply.withWater', { until: status.until });
        tone = 'ok';
        break;
      case 'LATER_TODAY':
        message = t('supply.laterToday', { start: status.startTime, end: status.endTime });
        tone = 'wait';
        break;
      case 'NO_MORE_TODAY':
        message = status.next
          ? `${t('supply.noMoreToday')}. ${t('supply.nextTurn', {
              day: t(`days.${status.next.dayOfWeek}`).toLowerCase(),
              start: status.next.startTime,
              end: status.next.endTime,
            })}`
          : t('supply.noMoreToday');
        tone = 'wait';
        break;
      default:
        message = t('supply.noSchedule');
        tone = 'wait';
    }
  }

  return (
    <section
      aria-live="polite"
      className={cx(
        'rounded-xl border-2 p-4',
        tone === 'ok' && 'border-green-700 bg-green-50',
        tone === 'wait' && 'border-agua-600 bg-agua-50',
        tone === 'alert' && 'border-red-700 bg-red-50',
      )}
    >
      <h2 className="text-base font-semibold text-slate-700">
        {t('supply.title')} · {sectorName}
      </h2>
      <p className="mt-1 text-2xl font-bold text-slate-900">{message}</p>
    </section>
  );
}
