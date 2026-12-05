import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { PathOptions } from 'leaflet';
import type { DashboardSummary, ExportType } from '@aquagest/shared';
import { useT } from '../i18n';
import { errorMessage } from '../lib/errors';
import { formatDateInline } from '../lib/format';
import { useSectorsGeo } from '../lib/queries';
import {
  downloadExport,
  formatNumber,
  heatColor,
  heatLegend,
  type DateRange,
} from '../lib/reports';
import { SectorMap } from './SectorMap';
import { Alert, Button, cx, TextField } from './ui';

/** Indicador grande: un número que se lee de un vistazo. */
export function StatTile({
  label,
  value,
  hint,
  to,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  to?: string;
  /** "alert" = requiere atención (borde rojo + icono, nunca solo el color). */
  tone?: 'neutral' | 'alert';
}) {
  const body = (
    <>
      <span className="text-base font-semibold text-slate-700">{label}</span>
      <span className="flex items-center gap-2 text-4xl font-bold tabular-nums text-slate-900">
        {tone === 'alert' && (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-red-700 text-xl text-white"
          >
            !
          </span>
        )}
        {value}
      </span>
      {hint && <span className="text-sm text-slate-700">{hint}</span>}
    </>
  );
  const className = cx(
    'flex min-h-32 flex-col gap-1 rounded-xl border-2 bg-white p-4',
    tone === 'alert' ? 'border-red-700' : 'border-slate-200',
    to && 'hover:border-agua-700 focus-visible:border-agua-700',
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/**
 * Barras horizontales de una sola serie (un tono). Cada barra lleva su valor
 * escrito, así que se lee sin depender del color ni de la longitud.
 */
export function BarList({
  title,
  hint,
  items,
}: {
  title: string;
  hint?: string;
  items: { key: string; label: string; value: number }[];
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        {hint && <p className="text-sm text-slate-700">{hint}</p>}
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li
            key={item.key}
            className="grid grid-cols-[10rem_1fr_3rem] items-center gap-3"
            title={`${item.label}: ${item.value}`}
          >
            <span className="truncate">{item.label}</span>
            <span className="h-5 rounded-r bg-slate-100" aria-hidden="true">
              <span
                className="block h-full rounded-r bg-agua-700"
                style={{ width: item.value ? `${Math.max(2, (item.value / max) * 100)}%` : 0 }}
              />
            </span>
            <span className="text-right font-bold tabular-nums">{item.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const EMPTY_STYLE: PathOptions = {
  color: '#475569',
  weight: 1.5,
  fillColor: '#ffffff',
  fillOpacity: 0.1,
};

/** Mapa de coropletas: cada sector se colorea según sus incidencias del periodo. */
export function SectorHeatMap({ summary }: { summary: DashboardSummary }) {
  const t = useT();
  const geo = useSectorsGeo();
  const byId = new Map(summary.sectors.map((s) => [s.sectorId, s]));
  const max = Math.max(0, ...summary.sectors.map((s) => s.incidents));
  const legend = heatLegend(max);

  const style = (sectorId: string): PathOptions => {
    const fill = heatColor(byId.get(sectorId)?.incidents ?? 0, max);
    return fill ? { color: '#7c2d12', weight: 2, fillColor: fill, fillOpacity: 0.75 } : EMPTY_STYLE;
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-xl font-semibold">{t('dashboard.heatTitle')}</h2>
        <p className="text-sm text-slate-700">{t('dashboard.heatHint')}</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-2">
          <SectorMap
            sectors={geo.data}
            height={360}
            label={t('dashboard.heatMapLabel')}
            featureStyle={style}
            styleKey={`${summary.from}-${summary.to}-${summary.sectors.map((s) => s.incidents).join('.')}`}
            tooltip={(f) => {
              const row = byId.get(f.properties.id);
              return [
                f.properties.name,
                t('dashboard.heatTooltip', { count: row?.incidents ?? 0 }),
                t('dashboard.heatTooltipOpen', {
                  incidents: row?.openIncidents ?? 0,
                  claims: row?.openClaims ?? 0,
                }),
              ];
            }}
          />
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-hidden="true">
            <li className="flex items-center gap-2">
              <span className="h-4 w-6 rounded border-2 border-slate-500 bg-white" />
              {t('dashboard.legendNone')}
            </li>
            {legend.map((step) => (
              <li key={step.color} className="flex items-center gap-2">
                <span className="h-4 w-6 rounded" style={{ background: step.color }} />
                {step.from === step.to
                  ? t('dashboard.legendSingle', { from: step.from })
                  : t('dashboard.legendRange', { from: step.from, to: step.to })}
              </li>
            ))}
          </ul>
          {summary.incidentsWithoutSector > 0 && (
            <p className="text-sm text-slate-700">
              {t('dashboard.withoutSector', { count: summary.incidentsWithoutSector })}
            </p>
          )}
        </div>
        {/* La tabla es la vista accesible del mapa (y sirve para leer valores exactos). */}
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="pb-2 text-left font-semibold">{t('dashboard.sectorTable')}</caption>
            <thead className="bg-slate-100 text-sm">
              <tr>
                <th className="p-2">{t('dashboard.sector')}</th>
                <th className="p-2 text-right">{t('dashboard.reported')}</th>
                <th className="p-2 text-right">{t('dashboard.open')}</th>
                <th className="p-2 text-right">{t('dashboard.claimsOpen')}</th>
              </tr>
            </thead>
            <tbody>
              {summary.sectors.map((s) => (
                <tr key={s.sectorId} className="border-t border-slate-200">
                  <th scope="row" className="flex items-center gap-2 p-2 font-normal">
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 rounded-sm border border-slate-500"
                      style={{ background: heatColor(s.incidents, max) ?? '#ffffff' }}
                    />
                    {s.name}
                  </th>
                  <td className="p-2 text-right font-bold tabular-nums">{s.incidents}</td>
                  <td className="p-2 text-right tabular-nums">{s.openIncidents}</td>
                  <td className="p-2 text-right tabular-nums">{s.openClaims}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/** Descarga de reportes CSV (supervisión y administración). */
export function ExportPanel({ initial, isAdmin }: { initial: DateRange; isAdmin: boolean }) {
  const t = useT();
  const [range, setRange] = useState(initial);
  const [busy, setBusy] = useState<ExportType | null>(null);
  const [result, setResult] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const types: ExportType[] = ['incidencias', 'reclamos', 'lecturas-anomalas'];
  if (isAdmin) types.push('auditoria');

  const download = async (type: ExportType) => {
    const name = t(`exports.types.${type}`);
    setBusy(type);
    setResult(null);
    try {
      const { rows, truncated } = await downloadExport(type, range);
      setResult({
        kind: 'success',
        text: t(truncated ? 'exports.truncated' : 'exports.done', {
          name,
          rows: formatNumber(rows),
        }),
      });
    } catch (error) {
      setResult({ kind: 'error', text: errorMessage(error, t) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-xl font-semibold">{t('exports.title')}</h2>
        <p className="text-sm text-slate-700">
          {t('exports.hint', {
            from: formatDateInline(`${range.from}T12:00:00Z`),
            to: formatDateInline(`${range.to}T12:00:00Z`),
          })}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="w-48">
          <TextField
            type="date"
            label={t('exports.from')}
            value={range.from}
            max={range.to}
            onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))}
          />
        </div>
        <div className="w-48">
          <TextField
            type="date"
            label={t('exports.to')}
            value={range.to}
            min={range.from}
            onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {types.map((type) => (
          <Button
            key={type}
            variant="secondary"
            disabled={busy !== null}
            aria-busy={busy === type}
            onClick={() => void download(type)}
          >
            {busy === type
              ? t('exports.downloading')
              : t('exports.download', { name: t(`exports.types.${type}`) })}
          </Button>
        ))}
      </div>
      {isAdmin && <p className="text-sm text-slate-700">{t('exports.auditWarning')}</p>}
      {result && <Alert kind={result.kind}>{result.text}</Alert>}
    </section>
  );
}
