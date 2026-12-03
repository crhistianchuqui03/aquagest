import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CLAIM_STATUS_FLOW,
  isClaimOpen,
  type ClaimDetail,
  type ClaimSummary,
  type Paginated,
} from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import {
  ClaimStatusBadge,
  ClaimTimeline,
  DeadlineBox,
  DeadlineText,
} from '../../components/claims';
import { AuthorizedPhoto } from '../../components/incidents';
import { Alert, Button, SelectField, TextField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { useClaim, useStaffOptions } from '../../lib/claims';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';

const PAGE_SIZE = 20;
const TABS = ['OPEN', 'OVERDUE', 'MINE', 'CLOSED', 'ALL'] as const;
type Tab = (typeof TABS)[number];

const TAB_PARAMS: Record<Tab, Record<string, string>> = {
  OPEN: { open: 'true' },
  OVERDUE: { overdue: 'true' },
  MINE: { mine: 'true', open: 'true' },
  CLOSED: {},
  ALL: {},
};

/** Bandeja de reclamos: tabla ordenada por plazo y detalle para responder. */
export function ClaimsAdminPage() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('OPEN');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
    ...TAB_PARAMS[tab],
  });
  if (applied) params.set('search', applied);

  const list = useQuery({
    queryKey: ['claims', 'admin', tab, page, applied],
    queryFn: async () => {
      if (tab !== 'CLOSED')
        return apiFetch<Paginated<ClaimSummary>>(`/claims?${params.toString()}`);
      // "Cerrados" = resueltos + rechazados: se piden ambos y se unen.
      const [resolved, rejected] = await Promise.all(
        ['RESUELTO', 'RECHAZADO'].map((status) => {
          const p = new URLSearchParams(params);
          p.set('status', status);
          return apiFetch<Paginated<ClaimSummary>>(`/claims?${p.toString()}`);
        }),
      );
      const items = [...resolved.items, ...rejected.items].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      return { items, total: resolved.total + rejected.total, page, pageSize: PAGE_SIZE };
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">{t('claimsAdmin.title')}</h1>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div role="group" aria-label={t('claimsAdmin.title')} className="flex flex-wrap gap-2">
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => {
                setTab(id);
                setPage(1);
              }}
              className={cx(
                'min-h-11 rounded-full px-4 font-semibold',
                tab === id
                  ? 'border-2 border-agua-700 bg-agua-700 text-white'
                  : id === 'OVERDUE'
                    ? 'border-2 border-red-700 bg-white text-red-800'
                    : 'border-2 border-slate-400 bg-white',
              )}
            >
              {t(`claimsAdmin.tabs.${id}`)}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setApplied(search.trim());
          }}
        >
          <div className="w-64">
            <TextField
              label={t('common.search')}
              placeholder={t('claimsAdmin.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button type="submit">{t('common.search')}</Button>
        </form>
      </div>

      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[3_1_520px] overflow-x-auto rounded-xl border-2 border-slate-200 bg-white">
          <table className="w-full min-w-[560px] text-left">
            <caption className="sr-only">{t('claimsAdmin.title')}</caption>
            <thead className="bg-slate-100">
              <tr>
                <th className="p-3">{t('claimsAdmin.code')}</th>
                <th className="p-3">{t('claimsAdmin.citizen')}</th>
                <th className="p-3">{t('claimsAdmin.category')}</th>
                <th className="p-3">{t('claimsAdmin.status')}</th>
                <th className="p-3">{t('claimsAdmin.deadline')}</th>
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((c) => (
                <tr
                  key={c.id}
                  className={cx('border-t border-slate-200', selected === c.id && 'bg-agua-50')}
                >
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => setSelected(c.id)}
                      className="min-h-8 font-mono font-bold text-agua-700 underline"
                    >
                      {c.code}
                    </button>
                    <div className="text-sm text-slate-700">{c.subject}</div>
                  </td>
                  <td className="p-3">
                    {c.ownerName}
                    {c.assignedToName && (
                      <div className="text-sm text-slate-600">→ {c.assignedToName}</div>
                    )}
                  </td>
                  <td className="p-3">{t(`claimCategories.${c.category}`)}</td>
                  <td className="p-3">
                    <ClaimStatusBadge status={c.status} />
                  </td>
                  <td className="p-3">
                    <DeadlineText claim={c} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.data?.items.length === 0 && <p className="p-4">{t('claimsAdmin.empty')}</p>}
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

        <section className="min-w-0 flex-[2_1_400px]">
          {selected ? (
            <ClaimPanel id={selected} />
          ) : (
            <p className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-lg text-slate-700">
              {t('claimsAdmin.selectHint')}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function ClaimPanel({ id }: { id: string }) {
  const t = useT();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const claim = useClaim(id);
  const canAssign = user?.role === 'SUPERVISOR' || user?.role === 'ADMIN';
  const staff = useStaffOptions(canAssign);
  const [note, setNote] = useState('');
  const [response, setResponse] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const done = (data: ClaimDetail) => {
    queryClient.setQueryData(['claims', 'detail', id], data);
    void queryClient.invalidateQueries({ queryKey: ['claims', 'admin'] });
    setError(null);
  };
  const failed = (e: unknown) => setError(errorMessage(e, t));

  const advance = useMutation({
    mutationFn: (status: 'EN_REVISION' | 'EN_ATENCION') =>
      apiFetch<ClaimDetail>(`/claims/${id}/status`, {
        method: 'PATCH',
        body: { status, ...(note.trim() ? { comment: note.trim() } : {}) },
      }),
    onSuccess: (data) => {
      done(data);
      setNote('');
    },
    onError: failed,
  });
  const respond = useMutation({
    mutationFn: (decision: 'RESUELTO' | 'RECHAZADO') =>
      apiFetch<ClaimDetail>(`/claims/${id}/response`, {
        method: 'POST',
        body: { decision, response: response.trim() },
      }),
    onSuccess: (data) => {
      done(data);
      setResponse('');
    },
    onError: failed,
  });
  const assign = useMutation({
    mutationFn: (userId: string | null) =>
      apiFetch<ClaimDetail>(`/claims/${id}/assignee`, { method: 'PATCH', body: { userId } }),
    onSuccess: done,
    onError: failed,
  });
  const addComment = useMutation({
    mutationFn: () =>
      apiFetch<ClaimDetail>(`/claims/${id}/comments`, {
        method: 'POST',
        body: { text: comment.trim() },
      }),
    onSuccess: (data) => {
      done(data);
      setComment('');
    },
    onError: failed,
  });

  const data = claim.data;
  if (claim.isError) return <Alert>{errorMessage(claim.error, t)}</Alert>;
  if (!data) return <p role="status">{t('common.loading')}</p>;

  const open = isClaimOpen(data.status);
  const next = CLAIM_STATUS_FLOW[data.status][0] as 'EN_REVISION' | 'EN_ATENCION' | undefined;
  const responseOk = response.trim().length >= 20;
  const internal = data.history.filter((h) => h.isInternal);

  return (
    <article className="flex flex-col gap-4 rounded-xl border-2 border-slate-200 bg-white p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-lg font-bold text-agua-900">{data.code}</span>
          <h2 className="text-xl font-bold">{data.subject}</h2>
          <span className="text-sm text-slate-700">
            {t(`claimCategories.${data.category}`)} · {formatDateTime(data.createdAt)}
            {data.supplyNumber ? ` · ${t('claims.supply')} ${data.supplyNumber}` : ''}
            {data.sectorName ? ` · ${data.sectorName}` : ''}
          </span>
          {data.owner && (
            <span className="text-sm text-slate-700">{t('claimsAdmin.contact', data.owner)}</span>
          )}
        </div>
        <ClaimStatusBadge status={data.status} />
      </header>

      {error && <Alert>{error}</Alert>}
      <DeadlineBox claim={data} />
      <p className="whitespace-pre-line text-base">{data.description}</p>

      {data.attachments.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {data.attachments.map((a, i) => (
            <AuthorizedPhoto
              key={a.id}
              src={`/claims/${data.id}/attachments/${a.id}`}
              alt={t('claims.attachmentAlt', { n: i + 1 })}
              className="aspect-square w-full rounded-lg"
            />
          ))}
        </div>
      )}

      <SelectField
        label={t('claimsAdmin.assignee')}
        hint={canAssign ? undefined : t('claimsAdmin.assignOnlySupervisor')}
        value={data.assignedToId ?? ''}
        disabled={!canAssign || !open || assign.isPending}
        onChange={(e) => assign.mutate(e.target.value || null)}
      >
        <option value="">
          {data.assignedToName && !canAssign ? data.assignedToName : t('claimsAdmin.noAssignee')}
        </option>
        {staff.data?.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} · {t(`roles.${s.role}`)}
          </option>
        ))}
      </SelectField>

      {open && next && (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">{t('claimsAdmin.advance')}</h3>
          <TextField
            label={t('claimsAdmin.noteForCitizen')}
            optionalLabel={t('common.optional')}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={advance.isPending}
            onClick={() => advance.mutate(next)}
          >
            {next === 'EN_REVISION' ? t('claimsAdmin.toReview') : t('claimsAdmin.toAttention')}
          </Button>
        </section>
      )}

      {open ? (
        <section className="flex flex-col gap-2 rounded-xl border-2 border-agua-600 p-4">
          <label htmlFor="respuesta-formal" className="font-bold">
            {t('claimsAdmin.responseTitle')}
          </label>
          <textarea
            id="respuesta-formal"
            rows={4}
            maxLength={3000}
            aria-describedby="respuesta-formal-ayuda"
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            className="rounded-lg border-2 border-slate-400 p-3"
          />
          <p id="respuesta-formal-ayuda" className="text-sm text-slate-600">
            {t('claimsAdmin.responseHint')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!responseOk || respond.isPending}
              onClick={() => respond.mutate('RESUELTO')}
            >
              {t('claimsAdmin.resolve')}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={!responseOk || respond.isPending}
              onClick={() => respond.mutate('RECHAZADO')}
            >
              {t('claimsAdmin.reject')}
            </Button>
          </div>
        </section>
      ) : (
        data.response && (
          <section className="rounded-xl border-2 border-green-700 bg-green-50 p-4">
            <h3 className="font-bold">{t('claims.response')}</h3>
            <p className="whitespace-pre-line">{data.response}</p>
          </section>
        )
      )}

      <section className="flex flex-col gap-2">
        <h3 className="font-bold">
          {t('claimsAdmin.internalComments')}{' '}
          <span className="font-normal text-slate-600">({t('incidentsAdmin.internalHint')})</span>
        </h3>
        {internal.map((h) => (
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
          <label htmlFor="comentario-reclamo" className="sr-only">
            {t('claimsAdmin.internalComments')}
          </label>
          <input
            id="comentario-reclamo"
            className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-slate-400 px-3"
            placeholder={t('claimsAdmin.commentPlaceholder')}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            type="submit"
            className="px-4 py-2 text-base"
            disabled={addComment.isPending || comment.trim().length < 2}
          >
            {t('claimsAdmin.addComment')}
          </Button>
        </form>
      </section>

      <details className="border-t-2 border-slate-200 pt-3">
        <summary className="cursor-pointer font-bold">{t('claims.timeline')}</summary>
        <div className="mt-3">
          <ClaimTimeline history={data.history} asStaff />
        </div>
      </details>
    </article>
  );
}
