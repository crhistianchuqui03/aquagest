import type { ConsumptionPeriod } from '@aquagest/shared';
import { useT } from '../i18n';
import { formatShortDate } from '../lib/format';
import { cx } from './ui';

/**
 * Barras del consumo mensual (equivalente a 30 días) con la línea del
 * promedio. La barra más reciente se pinta en rojo si es anómala.
 */
export function ConsumptionChart({
  periods,
  average,
  lastAnomalous,
}: {
  periods: ConsumptionPeriod[];
  average: number | null;
  lastAnomalous: boolean;
}) {
  const t = useT();
  const shown = periods.slice(-8);
  const max = Math.max(1, ...shown.map((p) => p.monthly), average ?? 0) * 1.15;
  const label = t('consumption.chartLabel', {
    list: shown.map((p) => `${formatShortDate(`${p.to}T12:00:00Z`)} ${p.monthly}`).join(', '),
    avg: average ?? '—',
  });

  return (
    <figure className="m-0 flex flex-col gap-2">
      <div
        role="img"
        aria-label={label}
        className="relative flex h-44 items-end gap-2 border-b-2 border-slate-300 px-1"
      >
        {average !== null && (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 border-t-2 border-dashed border-slate-600"
            style={{ bottom: `${(average / max) * 100}%` }}
          >
            <span className="absolute -top-6 left-0 bg-white px-1 text-sm font-semibold text-slate-700">
              {t('consumption.average', { avg: average })}
            </span>
          </div>
        )}
        {shown.map((p, i) => {
          const last = i === shown.length - 1;
          return (
            <div key={p.to} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs font-bold">{Math.round(p.monthly)}</span>
              <div
                className={cx(
                  'w-full rounded-t',
                  last ? (lastAnomalous ? 'bg-red-700' : 'bg-agua-700') : 'bg-sky-300',
                )}
                style={{ height: `${Math.max(2, (p.monthly / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="flex gap-2 px-1">
        {shown.map((p) => (
          <span key={p.to} className="flex-1 text-center text-xs text-slate-600">
            {/* "mar, 2 jun." → "2 jun." (sin el día de la semana) */}
            {formatShortDate(`${p.to}T12:00:00Z`).replace(/^\S+\s/, '')}
          </span>
        ))}
      </div>
      <figcaption className="text-sm text-slate-600">{t('consumption.chartHint')}</figcaption>
    </figure>
  );
}
