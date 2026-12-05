import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CLAIM_STATUSES,
  DASHBOARD_RANGES,
  INCIDENT_TYPES,
  lastDaysRange,
  limaParts,
} from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { BarList, ExportPanel, SectorHeatMap, StatTile } from '../../components/dashboard';
import { OutageStatusBadge } from '../../components/OutageCard';
import { Alert, SelectField } from '../../components/ui';
import { useT } from '../../i18n';
import { errorMessage } from '../../lib/errors';
import { formatLongDate, formatTimeRange } from '../../lib/format';
import { useUpcomingOutages } from '../../lib/queries';
import { formatDuration, useDashboard } from '../../lib/reports';

/** Inicio del panel: indicadores del servicio, mapa de calor y reportes. */
export function PanelHomePage() {
  const t = useT();
  const { user } = useAuth();
  const [days, setDays] = useState<number>(30);
  const range = useMemo(() => lastDaysRange(days), [days]);
  const dashboard = useDashboard(range);
  const outages = useUpcomingOutages(null);
  if (!user) return null;

  const data = dashboard.data;
  const canExport = user.role === 'SUPERVISOR' || user.role === 'ADMIN';
  const resolution = formatDuration(data?.incidents.avgResolutionHours ?? null);
  const response = formatDuration(data?.claims.avgResponseHours ?? null);
  const nextOutages = outages.data?.items.slice(0, 5) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-lg text-slate-700">
            {t('panel.greeting', { name: user.firstName })} ·{' '}
            {t('panel.roleLabel', { role: t(`roles.${user.role}`) })}
          </p>
          <h1 className="text-3xl font-bold">{t('dashboard.title')}</h1>
          <p className="text-slate-700">{t('dashboard.rangeHint')}</p>
        </div>
        <div className="flex items-end gap-4">
          {data && (
            <p className="pb-3 text-sm text-slate-600" aria-live="polite">
              {t('dashboard.updatedAt', { time: limaParts(new Date(data.generatedAt)).time })}
            </p>
          )}
          <div className="w-48">
            <SelectField
              label={t('dashboard.range')}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {DASHBOARD_RANGES.map((d) => (
                <option key={d} value={d}>
                  {t('dashboard.rangeOption', { days: d })}
                </option>
              ))}
            </SelectField>
          </div>
        </div>
      </div>

      {dashboard.isError && <Alert>{errorMessage(dashboard.error, t)}</Alert>}
      {!data && dashboard.isLoading && <p>{t('common.loading')}</p>}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatTile
              label={t('dashboard.openIncidents')}
              value={data.incidents.open}
              hint={
                <>
                  {t('dashboard.unassigned', { count: data.incidents.unassigned })}
                  <br />
                  {t('dashboard.reportedVsResolved', {
                    reported: data.incidents.reported,
                    resolved: data.incidents.resolved,
                  })}
                </>
              }
              to="/panel/incidencias"
            />
            <StatTile
              label={t('dashboard.openClaims')}
              value={data.claims.open}
              hint={t('dashboard.filed', { count: data.claims.filed })}
              to="/panel/reclamos"
            />
            <StatTile
              label={t('dashboard.overdueClaims')}
              value={data.claims.overdue}
              hint={data.claims.overdue ? t('dashboard.overdueHint') : t('dashboard.noneOverdue')}
              tone={data.claims.overdue ? 'alert' : 'neutral'}
              to="/panel/reclamos"
            />
            <StatTile
              label={t('dashboard.avgResolution')}
              value={
                resolution ? t(`dashboard.${resolution.unit}`, { value: resolution.value }) : '—'
              }
              hint={
                resolution
                  ? t('dashboard.avgResolutionHint', { count: data.incidents.resolved })
                  : t('dashboard.noData')
              }
            />
            <StatTile
              label={t('dashboard.avgResponse')}
              value={response ? t(`dashboard.${response.unit}`, { value: response.value }) : '—'}
              hint={
                data.claims.onTimePercent === null
                  ? t('dashboard.noData')
                  : t('dashboard.avgResponseHint', {
                      onTime: data.claims.onTimePercent,
                      count: data.claims.byStatus.RESUELTO + data.claims.byStatus.RECHAZADO,
                    })
              }
            />
            <StatTile
              label={t('dashboard.anomalous')}
              value={data.readings.anomalous}
              hint={t('dashboard.anomalousHint')}
              to="/panel/consumo"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BarList
              title={t('dashboard.claimsByStatus')}
              hint={t('dashboard.claimsByStatusHint')}
              items={CLAIM_STATUSES.map((s) => ({
                key: s,
                label: t(`claimStatus.${s}`),
                value: data.claims.byStatus[s],
              }))}
            />
            <BarList
              title={t('dashboard.openByType')}
              items={INCIDENT_TYPES.map((type) => ({
                key: type,
                label: t(`incidentTypes.${type}`),
                value: data.incidents.openByType[type],
              }))}
            />
          </div>

          <SectorHeatMap summary={data} />
        </>
      )}

      {canExport && <ExportPanel key={days} initial={range} isAdmin={user.role === 'ADMIN'} />}

      <section className="flex flex-col gap-2 rounded-xl border-2 border-slate-200 bg-white p-4">
        <h2 className="text-xl font-semibold">{t('panel.upcomingOutages')}</h2>
        {nextOutages.length === 0 && <p>{t('panel.noUpcomingOutages')}</p>}
        <ul className="flex flex-col gap-2">
          {nextOutages.map((o) => (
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
