import { useState } from 'react';
import { Link } from 'react-router-dom';
import { INCIDENT_TYPES, type IncidentType } from '@aquagest/shared';
import { IncidentMap, IncidentStatusBadge, TypeDot } from '../../components/incidents';
import { cx } from '../../components/ui';
import { useT } from '../../i18n';
import { formatDateTime } from '../../lib/format';
import { useIncidentMap } from '../../lib/incidents';

/** Mapa público de incidencias con filtros por tipo y estado. */
export function IncidentsMapPage() {
  const t = useT();
  const [type, setType] = useState<IncidentType | null>(null);
  const [open, setOpen] = useState(true);
  const points = useIncidentMap({ open, type });
  const items = points.data ?? [];

  const chip = (active: boolean) =>
    cx(
      'min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-base font-semibold',
      active
        ? 'border-2 border-agua-700 bg-agua-700 text-white'
        : 'border-2 border-slate-400 bg-white',
    );
  const tab = (active: boolean) =>
    cx(
      'min-h-11 rounded-lg text-lg font-semibold',
      active ? 'bg-agua-700 text-white' : 'border-2 border-agua-700 text-agua-900',
    );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-3xl font-bold">{t('incidents.mapTitle')}</h1>
        <p className="mt-1 text-base text-slate-700">{t('incidents.mapIntro')}</p>
      </div>

      <div
        role="group"
        aria-label={t('incidentsAdmin.filterType')}
        className="flex gap-2 overflow-x-auto pb-1"
      >
        <button
          type="button"
          className={chip(type === null)}
          aria-pressed={type === null}
          onClick={() => setType(null)}
        >
          {t('incidents.all')}
        </button>
        {INCIDENT_TYPES.map((value) => (
          <button
            key={value}
            type="button"
            className={chip(type === value)}
            aria-pressed={type === value}
            onClick={() => setType(value)}
          >
            {t(`incidentTypes.${value}`)}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label={t('incidentsAdmin.filterStatus')}
        className="grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          className={tab(open)}
          aria-pressed={open}
          onClick={() => setOpen(true)}
        >
          {t('incidents.open')}
        </button>
        <button
          type="button"
          className={tab(!open)}
          aria-pressed={!open}
          onClick={() => setOpen(false)}
        >
          {t('incidents.resolved')}
        </button>
      </div>

      <IncidentMap points={items} label={t('incidents.mapTitle')} />

      <h2 className="text-xl font-bold">{t('incidents.count', { count: items.length })}</h2>
      {points.isSuccess && items.length === 0 && <p className="text-lg">{t('incidents.empty')}</p>}
      <ul className="flex flex-col gap-3">
        {items.map((p) => (
          <li key={p.id} className="flex gap-3 rounded-xl border-2 border-slate-200 p-3">
            <TypeDot type={p.type} />
            <div className="flex flex-1 flex-col gap-0.5">
              <div className="flex justify-between gap-2">
                <span className="text-lg font-bold">{t(`incidentTypes.${p.type}`)}</span>
                <IncidentStatusBadge status={p.status} />
              </div>
              <span className="text-base text-slate-700">
                {t('incidents.reportNumber', { number: p.number })}
                {p.sectorName ? ` · ${p.sectorName}` : ''}
              </span>
              <span className="text-sm text-slate-600">{formatDateTime(p.createdAt)}</span>
            </div>
          </li>
        ))}
      </ul>
      <Link
        to="/app/reportar"
        className="rounded-lg bg-agua-700 px-5 py-3 text-center text-lg font-semibold text-white"
      >
        {t('incidents.newReport')}
      </Link>
    </div>
  );
}
