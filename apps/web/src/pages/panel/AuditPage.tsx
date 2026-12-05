import { useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  AUDIT_ENTITIES,
  lastDaysRange,
  type AuditLogEntry,
  type Paginated,
} from '@aquagest/shared';
import { Alert, Button, SelectField, TextField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { auditChanges, formatAuditValue } from '../../lib/audit';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';

const PAGE_SIZE = 25;

interface Filters {
  from: string;
  to: string;
  entity: string;
  action: string;
  user: string;
  entityId: string;
}

const initialFilters = (): Filters => ({
  ...lastDaysRange(30),
  entity: '',
  action: '',
  user: '',
  entityId: '',
});

/** Registro de auditoría (solo ADMIN): quién cambió qué y cuándo. */
export function AuditPage() {
  const t = useT();
  const [draft, setDraft] = useState<Filters>(initialFilters);
  const [filters, setFilters] = useState<Filters>(draft);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const list = useQuery({
    queryKey: ['audit', filters, page],
    queryFn: () => apiFetch<Paginated<AuditLogEntry>>(`/audit?${params.toString()}`),
    placeholderData: keepPreviousData,
  });
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  const apply = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setFilters({ ...draft, action: draft.action.trim().toUpperCase() });
  };
  const set = (key: keyof Filters) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-3xl font-bold">{t('audit.title')}</h1>
        <p className="mt-1 text-slate-700">{t('audit.intro')}</p>
      </div>

      <form onSubmit={apply} className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <TextField
            type="date"
            label={t('exports.from')}
            value={draft.from}
            max={draft.to}
            onChange={(e) => e.target.value && set('from')(e.target.value)}
          />
        </div>
        <div className="w-44">
          <TextField
            type="date"
            label={t('exports.to')}
            value={draft.to}
            min={draft.from}
            onChange={(e) => e.target.value && set('to')(e.target.value)}
          />
        </div>
        <div className="w-52">
          <SelectField
            label={t('audit.entity')}
            value={draft.entity}
            onChange={(e) => set('entity')(e.target.value)}
          >
            <option value="">{t('common.all')}</option>
            {AUDIT_ENTITIES.map((e) => (
              <option key={e} value={e}>
                {t(`audit.entities.${e}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-52">
          <TextField
            label={t('audit.action')}
            placeholder={t('audit.actionPlaceholder')}
            value={draft.action}
            maxLength={50}
            onChange={(e) => set('action')(e.target.value)}
          />
        </div>
        <div className="w-52">
          <TextField
            label={t('audit.user')}
            placeholder={t('audit.userPlaceholder')}
            value={draft.user}
            maxLength={100}
            onChange={(e) => set('user')(e.target.value)}
          />
        </div>
        <div className="w-60">
          <TextField
            label={t('audit.entityId')}
            value={draft.entityId}
            maxLength={64}
            onChange={(e) => set('entityId')(e.target.value)}
          />
        </div>
        <div className="flex gap-2 pb-0.5">
          <Button type="submit">{t('audit.apply')}</Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const reset = initialFilters();
              setDraft(reset);
              setFilters(reset);
              setPage(1);
            }}
          >
            {t('audit.clear')}
          </Button>
        </div>
      </form>

      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}
      {list.data && (
        <p className="text-slate-700" aria-live="polite">
          {t('audit.total', { total: list.data.total })}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border-2 border-slate-200 bg-white">
        <table className="w-full min-w-[860px] text-left">
          <caption className="sr-only">{t('audit.title')}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">{t('audit.date')}</th>
              <th className="p-3">{t('audit.who')}</th>
              <th className="p-3">{t('audit.what')}</th>
              <th className="p-3">{t('audit.detail')}</th>
            </tr>
          </thead>
          <tbody>
            {list.data?.items.map((entry) => (
              <AuditRow
                key={entry.id}
                entry={entry}
                expanded={open === entry.id}
                onToggle={() => setOpen(open === entry.id ? null : entry.id)}
              />
            ))}
          </tbody>
        </table>
        {list.data?.items.length === 0 && <p className="p-4">{t('audit.empty')}</p>}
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

function AuditRow({
  entry,
  expanded,
  onToggle,
}: {
  entry: AuditLogEntry;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const changes = auditChanges(entry.before, entry.after);
  const entityLabel = (AUDIT_ENTITIES as readonly string[]).includes(entry.entity)
    ? t(`audit.entities.${entry.entity as (typeof AUDIT_ENTITIES)[number]}`)
    : entry.entity;
  const detailId = `audit-${entry.id}`;

  return (
    <tr className="border-t border-slate-200 align-top">
      <td className="whitespace-nowrap p-3">{formatDateTime(entry.createdAt)}</td>
      <td className="p-3">
        {entry.user ? (
          <>
            {entry.user.name}
            <div className="text-sm text-slate-600">
              {entry.user.email} · {t(`roles.${entry.user.role}`)}
            </div>
          </>
        ) : (
          <span className="text-slate-600">{t('audit.system')}</span>
        )}
        {entry.ip && (
          <div className="text-sm text-slate-600">{t('audit.origin', { ip: entry.ip })}</div>
        )}
      </td>
      <td className="p-3">
        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-sm">{entry.action}</span>
        <div>{entityLabel}</div>
        {entry.entityId && (
          <div className="break-all font-mono text-xs text-slate-600">{entry.entityId}</div>
        )}
      </td>
      <td className="p-3">
        {changes.length === 0 ? (
          <span className="text-slate-600">{t('audit.noChanges')}</span>
        ) : (
          <>
            <button
              type="button"
              className="min-h-11 font-semibold text-agua-700 underline"
              aria-expanded={expanded}
              aria-controls={detailId}
              onClick={onToggle}
            >
              {expanded ? t('audit.hideDetail') : t('audit.showDetail')} ({changes.length})
            </button>
            {expanded && (
              <table id={detailId} className="mt-2 w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-700">
                    <th className="pr-3">{t('audit.field')}</th>
                    <th className="pr-3">{t('audit.before')}</th>
                    <th>{t('audit.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.field} className="border-t border-slate-100 align-top">
                      <th scope="row" className="pr-3 font-mono font-normal">
                        {c.field}
                      </th>
                      <td className="max-w-56 break-words pr-3 text-red-800">
                        {formatAuditValue(c.before)}
                      </td>
                      <td className="max-w-56 break-words text-green-800">
                        {formatAuditValue(c.after)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </td>
    </tr>
  );
}
