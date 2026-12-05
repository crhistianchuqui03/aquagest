import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BUSINESS_DEFAULTS, type AnomalousReading, type Paginated } from '@aquagest/shared';
import { AuthorizedPhoto } from '../../components/incidents';
import { Alert, Button, SelectField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { formatDateInline } from '../../lib/format';
import { useSectorOptions } from '../../lib/queries';

const PAGE_SIZE = 20;

/** Lecturas con consumo anómalo: para revisar fugas o errores de facturación. */
export function AnomalousReadingsPage() {
  const t = useT();
  const sectors = useSectorOptions();
  const [sectorId, setSectorId] = useState('');
  const [page, setPage] = useState(1);
  const [photo, setPhoto] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (sectorId) params.set('sectorId', sectorId);
  const list = useQuery({
    queryKey: ['readings', 'anomalous', sectorId, page],
    queryFn: () =>
      apiFetch<Paginated<AnomalousReading>>(`/readings/anomalous?${params.toString()}`),
    placeholderData: keepPreviousData,
  });
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-3xl font-bold">{t('anomalousAdmin.title')}</h1>
        <p className="mt-1 text-slate-700">
          {t('anomalousAdmin.intro', { threshold: BUSINESS_DEFAULTS.anomalyThresholdPercent })}
        </p>
      </div>
      <div className="w-60">
        <SelectField
          label={t('anomalousAdmin.sector')}
          value={sectorId}
          onChange={(e) => {
            setPage(1);
            setSectorId(e.target.value);
          }}
        >
          <option value="">{t('common.all')}</option>
          {sectors.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
      </div>
      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}

      <div className="overflow-x-auto rounded-xl border-2 border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-left">
          <caption className="sr-only">{t('anomalousAdmin.title')}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">{t('anomalousAdmin.date')}</th>
              <th className="p-3">{t('anomalousAdmin.supply')}</th>
              <th className="p-3">{t('anomalousAdmin.owner')}</th>
              <th className="p-3">{t('anomalousAdmin.sector')}</th>
              <th className="p-3">{t('anomalousAdmin.consumption')}</th>
              <th className="p-3">{t('anomalousAdmin.deviation')}</th>
              <th className="p-3">{t('anomalousAdmin.photo')}</th>
            </tr>
          </thead>
          <tbody>
            {list.data?.items.map((r) => (
              <tr key={r.id} className="border-t border-slate-200 align-top">
                <td className="p-3">{formatDateInline(`${r.readingDate}T12:00:00Z`)}</td>
                <td className="p-3 font-mono">{r.supplyNumber}</td>
                <td className="p-3">
                  {r.ownerName ?? '—'}
                  {r.ownerPhone && <div className="text-sm text-slate-600">{r.ownerPhone}</div>}
                </td>
                <td className="p-3">{r.sectorName ?? '—'}</td>
                <td className="p-3">
                  {r.consumption} m³
                  <div className="text-sm text-slate-600">
                    {t('consumption.average', { avg: r.averageConsumption ?? '—' })}
                  </div>
                </td>
                <td className="p-3 font-bold text-red-800">
                  +{Math.round(r.deviationPercent ?? 0)}%
                </td>
                <td className="p-3">
                  {r.hasPhoto && (
                    <button
                      type="button"
                      className="min-h-11 font-semibold text-agua-700 underline"
                      aria-expanded={photo === r.id}
                      onClick={() => setPhoto(photo === r.id ? null : r.id)}
                    >
                      {photo === r.id ? t('consumption.hidePhoto') : t('consumption.seePhoto')}
                    </button>
                  )}
                  {photo === r.id && (
                    <AuthorizedPhoto
                      src={`/supplies/${r.supplyId}/readings/${r.id}/photo`}
                      alt={t('consumption.photoAlt', { date: r.readingDate })}
                      className="mt-2 h-40 w-56 rounded-lg"
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data?.items.length === 0 && <p className="p-4">{t('anomalousAdmin.empty')}</p>}
      </div>
      <div className="flex items-center justify-end gap-3">
        <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          {t('common.previous')}
        </Button>
        <span>{t('common.pageOf', { page, pages: totalPages })}</span>
        <Button
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
        >
          {t('common.next')}
        </Button>
      </div>
    </div>
  );
}
