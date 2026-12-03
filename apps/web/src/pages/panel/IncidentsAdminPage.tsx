import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  INCIDENT_STATUSES,
  INCIDENT_TRANSITIONS,
  INCIDENT_TYPES,
  type IncidentDetail,
  type IncidentStatus,
  type IncidentSummary,
  type IncidentType,
  type Paginated,
} from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import {
  AuthorizedPhoto,
  IncidentMap,
  IncidentStatusBadge,
  IncidentTimeline,
  TypeDot,
} from '../../components/incidents';
import { Alert, Button, SelectField, TextField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import { useCrews, useIncidentDetail } from '../../lib/incidents';
import { useSectorOptions } from '../../lib/queries';

const PAGE_SIZE = 20;

/** Bandeja de incidencias del panel: filtros a la izquierda, detalle a la derecha. */
export function IncidentsAdminPage() {
  const t = useT();
  const sectors = useSectorOptions();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<IncidentStatus | 'OPEN' | ''>('OPEN');
  const [type, setType] = useState<IncidentType | ''>('');
  const [sectorId, setSectorId] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status === 'OPEN') params.set('open', 'true');
  else if (status) params.set('status', status);
  if (type) params.set('type', type);
  if (sectorId) params.set('sectorId', sectorId);
  if (appliedSearch) params.set('search', appliedSearch);

  const list = useQuery({
    queryKey: ['incidents', 'admin', params.toString()],
    queryFn: () => apiFetch<Paginated<IncidentSummary>>(`/incidents?${params.toString()}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  const reset = () => setPage(1);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('incidentsAdmin.title')}</h1>

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          reset();
          setAppliedSearch(search.trim());
        }}
      >
        <div className="w-48">
          <SelectField
            label={t('incidentsAdmin.filterStatus')}
            value={status}
            onChange={(e) => {
              reset();
              setStatus(e.target.value as IncidentStatus | 'OPEN' | '');
            }}
          >
            <option value="OPEN">{t('incidentsAdmin.onlyOpen')}</option>
            <option value="">{t('common.all')}</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`incidentStatus.${s}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-52">
          <SelectField
            label={t('incidentsAdmin.filterType')}
            value={type}
            onChange={(e) => {
              reset();
              setType(e.target.value as IncidentType | '');
            }}
          >
            <option value="">{t('common.all')}</option>
            {INCIDENT_TYPES.map((v) => (
              <option key={v} value={v}>
                {t(`incidentTypes.${v}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-48">
          <SelectField
            label={t('incidentsAdmin.filterSector')}
            value={sectorId}
            onChange={(e) => {
              reset();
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
        <div className="min-w-56 flex-1">
          <TextField
            label={t('common.search')}
            placeholder={t('incidentsAdmin.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button type="submit">{t('common.search')}</Button>
      </form>

      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}

      <div className="flex flex-wrap items-start gap-5">
        <section
          aria-label={t('incidentsAdmin.title')}
          className="min-w-0 flex-[1_1_360px] overflow-hidden rounded-xl border-2 border-slate-200 bg-white"
        >
          {list.data?.items.length === 0 && <p className="p-4">{t('incidents.empty')}</p>}
          <ul>
            {list.data?.items.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  aria-pressed={selected === i.id}
                  onClick={() => setSelected(i.id)}
                  className={cx(
                    'flex w-full gap-3 border-b border-slate-200 p-4 text-left',
                    selected === i.id
                      ? 'bg-agua-50 shadow-[inset_4px_0_0_#075985]'
                      : 'bg-white hover:bg-slate-50',
                  )}
                >
                  <TypeDot type={i.type} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex justify-between gap-2">
                      <span className="font-bold">
                        N.º {i.number} · {t(`incidentTypes.${i.type}`)}
                      </span>
                      <IncidentStatusBadge status={i.status} />
                    </span>
                    <span className="truncate text-sm text-slate-700">
                      {[i.address, i.sectorName].filter(Boolean).join(' · ') || '—'}
                    </span>
                    <span className="text-sm text-slate-600">
                      {formatDateTime(i.createdAt)}
                      {i.crewName ? ` · ${i.crewName}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2 p-3">
            <Button
              variant="secondary"
              className="px-3 py-2 text-base"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              {t('common.previous')}
            </Button>
            <span className="text-sm">{t('common.pageOf', { page, pages: totalPages })}</span>
            <Button
              variant="secondary"
              className="px-3 py-2 text-base"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t('common.next')}
            </Button>
          </div>
        </section>

        <section aria-label={t('incidentsAdmin.history')} className="min-w-0 flex-[2_1_460px]">
          {selected ? (
            <IncidentPanel id={selected} />
          ) : (
            <p className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-lg text-slate-700">
              {t('incidentsAdmin.selectHint')}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function IncidentPanel({ id }: { id: string }) {
  const t = useT();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const incident = useIncidentDetail(id);
  const canAssign = user?.role === 'SUPERVISOR' || user?.role === 'ADMIN';
  const crews = useCrews(true);
  const [nextStatus, setNextStatus] = useState<IncidentStatus | ''>('');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onDone = (data: IncidentDetail) => {
    queryClient.setQueryData(['incidents', 'detail', id], data);
    void queryClient.invalidateQueries({ queryKey: ['incidents', 'admin'] });
    void queryClient.invalidateQueries({ queryKey: ['crews'] });
    setError(null);
  };
  const onError = (e: unknown) => setError(errorMessage(e, t));

  const changeStatus = useMutation({
    mutationFn: () =>
      apiFetch<IncidentDetail>(`/incidents/${id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, ...(reason.trim() ? { comment: reason.trim() } : {}) },
      }),
    onSuccess: (data) => {
      onDone(data);
      setNextStatus('');
      setReason('');
    },
    onError,
  });
  const assign = useMutation({
    mutationFn: (crewId: string | null) =>
      apiFetch<IncidentDetail>(`/incidents/${id}/crew`, { method: 'PATCH', body: { crewId } }),
    onSuccess: onDone,
    onError,
  });
  const addComment = useMutation({
    mutationFn: () =>
      apiFetch<IncidentDetail>(`/incidents/${id}/comments`, {
        method: 'POST',
        body: { text: comment.trim() },
      }),
    onSuccess: (data) => {
      onDone(data);
      setComment('');
    },
    onError,
  });

  const data = incident.data;
  if (incident.isError) return <Alert>{errorMessage(incident.error, t)}</Alert>;
  if (!data) return <p role="status">{t('common.loading')}</p>;

  const transitions = INCIDENT_TRANSITIONS[data.status];
  const discarding = nextStatus === 'DESCARTADA';
  const internalNotes = data.history.filter((h) => h.isInternal);

  return (
    <article className="flex flex-col gap-5 rounded-xl border-2 border-slate-200 bg-white p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-slate-600">
            {t('incidents.reportNumber', { number: data.number })} ·{' '}
            {formatDateTime(data.createdAt)}
          </span>
          <h2 className="text-2xl font-bold">{t(`incidentTypes.${data.type}`)}</h2>
          <span className="text-base text-slate-700">
            {[data.address, data.sectorName].filter(Boolean).join(' · ')}
          </span>
          {data.reporter && (
            <span className="text-sm text-slate-700">
              {t('incidentsAdmin.reporter', {
                name: data.reporter.name,
                phone: data.reporter.phone,
              })}
            </span>
          )}
        </div>
        <IncidentStatusBadge status={data.status} />
      </header>

      {error && <Alert>{error}</Alert>}
      <p className="text-lg">{data.description}</p>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <IncidentMap
            label={t('incidentsAdmin.location')}
            height={200}
            points={[
              {
                id: data.id,
                number: data.number,
                type: data.type,
                status: data.status,
                latitude: data.latitude,
                longitude: data.longitude,
                sectorName: data.sectorName,
                createdAt: data.createdAt,
              },
            ]}
          />
          <a
            href={`https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=18/${data.latitude}/${data.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold"
          >
            {t('incidentsAdmin.openInMap')}
          </a>
        </div>
        {data.photos.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {data.photos.map((p, i) => (
              <AuthorizedPhoto
                key={p.id}
                src={`/incidents/${data.id}/photos/${p.id}`}
                alt={t('incidents.photoAlt', { n: i + 1 })}
                className="aspect-square w-full rounded-lg"
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-5">
        <form
          className="flex min-w-60 flex-1 flex-col gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (nextStatus) changeStatus.mutate();
          }}
        >
          <h3 className="font-bold">{t('incidentsAdmin.changeStatus')}</h3>
          {transitions.length === 0 ? (
            <p className="text-slate-700">{t('incidentsAdmin.noTransitions')}</p>
          ) : (
            <div
              role="radiogroup"
              aria-label={t('incidentsAdmin.changeStatus')}
              className="flex flex-wrap gap-2"
            >
              {transitions.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={nextStatus === s}
                  onClick={() => setNextStatus(s)}
                  className={cx(
                    'min-h-11 rounded-lg px-3 font-semibold',
                    nextStatus === s
                      ? 'border-2 border-agua-700 bg-agua-700 text-white'
                      : 'border-2 border-slate-400 bg-white',
                  )}
                >
                  {t(`incidentStatus.${s}`)}
                </button>
              ))}
            </div>
          )}
          {nextStatus && (
            <>
              <TextField
                label={t('incidentsAdmin.reason')}
                hint={discarding ? t('incidentsAdmin.reasonRequired') : undefined}
                optionalLabel={discarding ? undefined : t('common.optional')}
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                type="submit"
                className="self-start"
                disabled={changeStatus.isPending || (discarding && reason.trim().length < 3)}
              >
                {t('incidentsAdmin.applyStatus')}
              </Button>
            </>
          )}
        </form>

        <div className="flex min-w-56 flex-1 flex-col gap-2">
          <SelectField
            label={t('incidentsAdmin.crew')}
            hint={canAssign ? undefined : t('incidentsAdmin.crewOnlySupervisor')}
            value={data.crewId ?? ''}
            disabled={
              !canAssign ||
              assign.isPending ||
              data.status === 'RESUELTA' ||
              data.status === 'DESCARTADA'
            }
            onChange={(e) => assign.mutate(e.target.value || null)}
          >
            <option value="">{t('incidentsAdmin.noCrew')}</option>
            {crews.data
              ?.filter((c) => c.isActive || c.id === data.crewId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.leaderName ? ` · ${c.leaderName}` : ''} ({c.openIncidents})
                </option>
              ))}
          </SelectField>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="font-bold">
          {t('incidentsAdmin.internalComments')}{' '}
          <span className="font-normal text-slate-600">({t('incidentsAdmin.internalHint')})</span>
        </h3>
        {internalNotes.map((h) => (
          <div key={h.id} className="rounded-lg bg-slate-100 p-3">
            <p className="text-sm font-semibold text-slate-700">
              {h.changedBy ?? '—'} · {formatDateTime(h.createdAt)}
            </p>
            <p>{h.comment}</p>
          </div>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (comment.trim().length >= 2) addComment.mutate();
          }}
        >
          <label htmlFor="comentario-interno" className="sr-only">
            {t('incidentsAdmin.internalComments')}
          </label>
          <input
            id="comentario-interno"
            className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-slate-400 px-3"
            placeholder={t('incidentsAdmin.commentPlaceholder')}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            type="submit"
            className="px-4 py-2 text-base"
            disabled={addComment.isPending || comment.trim().length < 2}
          >
            {t('incidentsAdmin.addComment')}
          </Button>
        </form>
      </section>

      <details className="border-t-2 border-slate-200 pt-3">
        <summary className="cursor-pointer font-bold">{t('incidentsAdmin.history')}</summary>
        <div className="mt-3">
          <IncidentTimeline history={data.history} asStaff />
        </div>
      </details>
    </article>
  );
}
