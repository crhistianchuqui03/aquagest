import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import type { IncidentSummary, Paginated } from '@aquagest/shared';
import {
  AuthorizedPhoto,
  IncidentStatusBadge,
  IncidentTimeline,
  TypeDot,
} from '../../components/incidents';
import { Alert } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import { useIncidentDetail } from '../../lib/incidents';

/** Lista de mis reportes. */
export function MyReportsPage() {
  const t = useT();
  const list = useQuery({
    queryKey: ['incidents', 'mine'],
    queryFn: () => apiFetch<Paginated<IncidentSummary>>('/incidents/mine?pageSize=50'),
  });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('incidents.myTitle')}</h1>
      <Link
        to="/app/reportar"
        className="rounded-lg bg-agua-700 px-5 py-3 text-center text-lg font-semibold text-white"
      >
        {t('incidents.newReport')}
      </Link>
      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}
      {list.data?.items.length === 0 && <p className="text-lg">{t('incidents.myEmpty')}</p>}
      <ul className="flex flex-col gap-3">
        {list.data?.items.map((i) => (
          <li key={i.id}>
            <Link
              to={`/app/mis-reportes/${i.id}`}
              className="flex gap-3 rounded-xl border-2 border-slate-300 p-4 text-slate-900 no-underline"
            >
              <TypeDot type={i.type} />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="flex justify-between gap-2">
                  <span className="text-lg font-bold">{t(`incidentTypes.${i.type}`)}</span>
                  <IncidentStatusBadge status={i.status} />
                </span>
                <span className="text-base text-slate-700">
                  {t('incidents.reportNumber', { number: i.number })}
                  {i.sectorName ? ` · ${i.sectorName}` : ''}
                </span>
                <span className="text-sm text-slate-600">{formatDateTime(i.createdAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Detalle de un reporte propio: estado, seguimiento y fotos. */
export function MyReportDetailPage() {
  const t = useT();
  const { id } = useParams();
  const incident = useIncidentDetail(id);

  if (incident.isError) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>{t('incidents.notFound')}</Alert>
        <Link to="/app/mis-reportes" className="font-semibold text-agua-700 underline">
          ← {t('incidents.myTitle')}
        </Link>
      </div>
    );
  }
  const data = incident.data;
  if (!data) return <p role="status">{t('common.loading')}</p>;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/app/mis-reportes" className="font-semibold text-agua-700 underline">
        ← {t('incidents.myTitle')}
      </Link>
      <div className="flex flex-col gap-1">
        <span className="text-base text-slate-600">
          {t('incidents.reportNumber', { number: data.number })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{t(`incidentTypes.${data.type}`)}</h1>
          <IncidentStatusBadge status={data.status} />
        </div>
        <span className="text-base text-slate-700">
          {[data.address, data.sectorName].filter(Boolean).join(' · ')}
        </span>
        {data.crewName && (
          <span className="text-base font-semibold">
            {t('incidents.crew', { crew: data.crewName })}
          </span>
        )}
      </div>
      <p className="text-lg">{data.description}</p>

      {data.photos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">{t('incidents.photos')}</h2>
          <div className="grid grid-cols-3 gap-2">
            {data.photos.map((p, i) => (
              <AuthorizedPhoto
                key={p.id}
                src={`/incidents/${data.id}/photos/${p.id}`}
                alt={t('incidents.photoAlt', { n: i + 1 })}
                className="aspect-square w-full rounded-lg"
              />
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">{t('incidents.timeline')}</h2>
        <IncidentTimeline history={data.history} />
      </section>
    </div>
  );
}
