import type { Outage } from '@aquagest/shared';
import { useT } from '../i18n';
import { formatLongDate, formatTimeRange } from '../lib/format';
import { cx } from './ui';

const STATUS_STYLE: Record<Outage['status'], string> = {
  PROGRAMADO: 'bg-amber-100 text-amber-900',
  EN_CURSO: 'bg-red-100 text-red-900',
  FINALIZADO: 'bg-slate-200 text-slate-800',
  CANCELADO: 'bg-slate-200 text-slate-800 line-through',
};

export function OutageStatusBadge({ status }: { status: Outage['status'] }) {
  const t = useT();
  return (
    <span className={cx('rounded px-2 py-1 text-sm font-semibold', STATUS_STYLE[status])}>
      {t(`outages.status.${status}`)}
    </span>
  );
}

/** Corte en formato tarjeta (app ciudadana). */
export function OutageCard({ outage }: { outage: Outage }) {
  const t = useT();
  return (
    <article className="rounded-xl border-2 border-slate-300 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold">{outage.sectorName}</h3>
        <OutageStatusBadge status={outage.status} />
        {outage.isEmergency && (
          <span className="rounded bg-red-700 px-2 py-1 text-sm font-semibold text-white">
            {t('outages.emergency')}
          </span>
        )}
      </div>
      <p className="mt-2 text-lg font-semibold">{formatLongDate(outage.startsAt)}</p>
      <p className="text-xl">{formatTimeRange(outage.startsAt, outage.endsAt)}</p>
      <p className="mt-1 text-base text-slate-700">
        <span className="font-semibold">{t('outages.reason')}:</span> {outage.reason}
      </p>
    </article>
  );
}
