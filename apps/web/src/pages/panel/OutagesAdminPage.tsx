import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BUSINESS_DEFAULTS,
  limaDateTimeToIso,
  limaParts,
  OUTAGE_STATUSES,
  type Outage,
  type OutageStatus,
  type Paginated,
} from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { OutageStatusBadge } from '../../components/OutageCard';
import { Alert, Button, SelectField, TextField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { formatDateTime, formatLongDate, formatTimeRange } from '../../lib/format';
import { useSectorOptions } from '../../lib/queries';

const PAGE_SIZE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

interface DeliveryStats {
  recipients: number;
  byChannel: Record<string, Record<string, number>>;
}

type Feedback = { kind: 'error' | 'success'; text: string } | null;

/** Gestión de cortes: SUPERVISOR y ADMIN programan, reprograman y cancelan; OPERADOR consulta. */
export function OutagesAdminPage() {
  const t = useT();
  const { user } = useAuth();
  const canPlan = user?.role === 'SUPERVISOR' || user?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const sectors = useSectorOptions();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<OutageStatus | ''>('');
  const [sectorId, setSectorId] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) params.set('status', status);
  if (sectorId) params.set('sectorId', sectorId);

  const outages = useQuery({
    queryKey: ['outages', 'admin', page, status, sectorId],
    queryFn: () => apiFetch<Paginated<Outage>>(`/outages?${params.toString()}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const totalPages = Math.max(1, Math.ceil((outages.data?.total ?? 0) / PAGE_SIZE));
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['outages'] });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('outagesAdmin.title')}</h1>
        {canPlan && (
          <Button variant="secondary" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? t('common.cancel') : t('outagesAdmin.new')}
          </Button>
        )}
      </div>

      {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}

      {showCreate && (
        <CreateOutageForm
          onDone={(text) => {
            setShowCreate(false);
            setFeedback({ kind: 'success', text });
            void refresh();
          }}
        />
      )}

      <div className="flex flex-wrap gap-3">
        <div className="w-56">
          <SelectField
            label={t('outagesAdmin.filterStatus')}
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as OutageStatus | '');
            }}
          >
            <option value="">{t('common.all')}</option>
            {OUTAGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`outages.status.${s}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-56">
          <SelectField
            label={t('outagesAdmin.filterSector')}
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
      </div>

      {outages.isError && <Alert>{errorMessage(outages.error, t)}</Alert>}
      {outages.data?.items.length === 0 && <p>{t('outages.empty')}</p>}

      <ul className="flex flex-col gap-3">
        {outages.data?.items.map((o) => (
          <OutageRow
            key={o.id}
            outage={o}
            canPlan={canPlan}
            onChanged={(text) => {
              setFeedback({ kind: 'success', text });
              void refresh();
            }}
            onError={(text) => setFeedback({ kind: 'error', text })}
          />
        ))}
      </ul>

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

/** Valores iniciales: dentro de 3 días, de 08:00 a 16:00 (cumple las 48 h). */
function defaultWindow() {
  const day = limaParts(new Date(Date.now() + 3 * DAY_MS)).dateKey;
  return { startDate: day, startTime: '08:00', endDate: day, endTime: '16:00' };
}

function CreateOutageForm({ onDone }: { onDone: (text: string) => void }) {
  const t = useT();
  const sectors = useSectorOptions();
  const [form, setForm] = useState({
    sectorId: '',
    reason: '',
    isEmergency: false,
    ...defaultWindow(),
  });
  const earliest = new Date(Date.now() + BUSINESS_DEFAULTS.outageNoticeHours * 60 * 60 * 1000);

  const create = useMutation({
    mutationFn: () =>
      apiFetch<Outage>('/outages', {
        method: 'POST',
        body: {
          sectorId: form.sectorId,
          reason: form.reason,
          isEmergency: form.isEmergency,
          startsAt: limaDateTimeToIso(form.startDate, form.startTime),
          endsAt: limaDateTimeToIso(form.endDate, form.endTime),
        },
      }),
    onSuccess: () => onDone(t('outagesAdmin.created')),
  });

  const set = (field: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  return (
    <form
      className="grid gap-4 rounded-xl border-2 border-agua-600 p-4 md:grid-cols-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <h2 className="text-xl font-semibold md:col-span-2">{t('outagesAdmin.new')}</h2>
      {create.isError && (
        <div className="md:col-span-2">
          <Alert>{errorMessage(create.error, t)}</Alert>
        </div>
      )}
      <div className="md:col-span-2">
        <SelectField
          label={t('outagesAdmin.sector')}
          required
          value={form.sectorId}
          onChange={set('sectorId')}
        >
          <option value="">{t('auth.sectorPlaceholder')}</option>
          {sectors.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label={t('outagesAdmin.startDate')}
        type="date"
        required
        value={form.startDate}
        onChange={set('startDate')}
      />
      <TextField
        label={t('outagesAdmin.startTime')}
        type="time"
        required
        value={form.startTime}
        onChange={set('startTime')}
      />
      <TextField
        label={t('outagesAdmin.endDate')}
        type="date"
        required
        value={form.endDate}
        onChange={set('endDate')}
      />
      <TextField
        label={t('outagesAdmin.endTime')}
        type="time"
        required
        value={form.endTime}
        onChange={set('endTime')}
      />
      <div className="md:col-span-2">
        <TextField
          label={t('outagesAdmin.reason')}
          required
          minLength={5}
          value={form.reason}
          onChange={set('reason')}
        />
      </div>
      <div className="flex flex-col gap-1 md:col-span-2">
        <label className="flex items-center gap-2 text-lg font-semibold">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={form.isEmergency}
            onChange={(e) => setForm((prev) => ({ ...prev, isEmergency: e.target.checked }))}
          />
          {t('outagesAdmin.emergency')}
        </label>
        <p className="text-base text-slate-700">{t('outagesAdmin.emergencyHelp')}</p>
        {!form.isEmergency && (
          <p className="text-base text-slate-700">
            {t('outagesAdmin.noticeHint', { date: formatDateTime(earliest.toISOString()) })}
          </p>
        )}
      </div>
      <Button type="submit" className="md:col-span-2" disabled={create.isPending || !form.sectorId}>
        {t('outagesAdmin.create')}
      </Button>
    </form>
  );
}

interface OutageRowProps {
  outage: Outage;
  canPlan: boolean;
  onChanged: (text: string) => void;
  onError: (text: string) => void;
}

function OutageRow({ outage, canPlan, onChanged, onError }: OutageRowProps) {
  const t = useT();
  const [mode, setMode] = useState<'none' | 'reschedule' | 'cancel' | 'delivery'>('none');
  const start = limaParts(new Date(outage.startsAt));
  const end = limaParts(new Date(outage.endsAt));
  const [draft, setDraft] = useState({
    startDate: start.dateKey,
    startTime: start.time,
    endDate: end.dateKey,
    endTime: end.time,
  });
  const [cancelReason, setCancelReason] = useState('');
  const editable = outage.status === 'PROGRAMADO' || outage.status === 'EN_CURSO';

  const reschedule = useMutation({
    mutationFn: () =>
      apiFetch<Outage>(`/outages/${outage.id}`, {
        method: 'PATCH',
        body: {
          // Si ya empezó, solo se envía la hora de fin.
          ...(outage.status === 'PROGRAMADO'
            ? { startsAt: limaDateTimeToIso(draft.startDate, draft.startTime) }
            : {}),
          endsAt: limaDateTimeToIso(draft.endDate, draft.endTime),
        },
      }),
    onSuccess: () => {
      setMode('none');
      onChanged(t('outagesAdmin.rescheduled'));
    },
    onError: (error) => onError(errorMessage(error, t)),
  });

  const cancel = useMutation({
    mutationFn: () =>
      apiFetch<Outage>(`/outages/${outage.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason },
      }),
    onSuccess: () => {
      setMode('none');
      onChanged(t('outagesAdmin.cancelled'));
    },
    onError: (error) => onError(errorMessage(error, t)),
  });

  const delivery = useQuery({
    queryKey: ['outages', 'delivery', outage.id],
    queryFn: () => apiFetch<DeliveryStats>(`/outages/${outage.id}/delivery`),
    enabled: mode === 'delivery',
  });

  const set = (field: keyof typeof draft) => (e: { target: { value: string } }) =>
    setDraft((prev) => ({ ...prev, [field]: e.target.value }));

  return (
    <li className="rounded-xl border-2 border-slate-300 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">{outage.sectorName}</h2>
        <OutageStatusBadge status={outage.status} />
        {outage.isEmergency && (
          <span className="rounded bg-red-700 px-2 py-1 text-sm font-semibold text-white">
            {t('outages.emergency')}
          </span>
        )}
        {!outage.notifiedAt && editable && (
          <span className="rounded bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-900">
            {t('outagesAdmin.notNotified')}
          </span>
        )}
      </div>
      <p className="mt-1 text-lg">
        {formatLongDate(outage.startsAt)} · {formatTimeRange(outage.startsAt, outage.endsAt)}
      </p>
      <p className="text-slate-700">
        <span className="font-semibold">{t('outages.reason')}:</span> {outage.reason}
      </p>
      {outage.cancelReason && (
        <p className="text-slate-700">
          <span className="font-semibold">{t('outagesAdmin.cancelReason')}:</span>{' '}
          {outage.cancelReason}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-3">
        <Button
          variant="secondary"
          className="px-3 py-2 text-base"
          onClick={() => setMode(mode === 'delivery' ? 'none' : 'delivery')}
        >
          {t('outagesAdmin.delivery')}
        </Button>
        {canPlan && editable && (
          <>
            <Button
              variant="secondary"
              className="px-3 py-2 text-base"
              onClick={() => setMode(mode === 'reschedule' ? 'none' : 'reschedule')}
            >
              {t('outagesAdmin.reschedule')}
            </Button>
            <Button
              variant="danger"
              className="px-3 py-2 text-base"
              onClick={() => setMode(mode === 'cancel' ? 'none' : 'cancel')}
            >
              {t('outagesAdmin.cancelOutage')}
            </Button>
          </>
        )}
      </div>

      {mode === 'delivery' && delivery.data && (
        <div className="mt-3 rounded-lg bg-slate-100 p-3">
          <p className="font-semibold">
            {t('outagesAdmin.deliverySummary', { recipients: delivery.data.recipients })}
          </p>
          <ul>
            {Object.entries(delivery.data.byChannel).map(([channel, counts]) => (
              <li key={channel}>
                {t(`outagesAdmin.channels.${channel}`)}:{' '}
                {Object.entries(counts)
                  .map(([s, n]) => `${n} ${t(`outagesAdmin.deliveryStatus.${s}`)}`)
                  .join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === 'reschedule' && (
        <form
          className="mt-3 grid gap-3 md:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            reschedule.mutate();
          }}
        >
          <TextField
            label={t('outagesAdmin.startDate')}
            type="date"
            disabled={outage.status !== 'PROGRAMADO'}
            value={draft.startDate}
            onChange={set('startDate')}
          />
          <TextField
            label={t('outagesAdmin.startTime')}
            type="time"
            disabled={outage.status !== 'PROGRAMADO'}
            value={draft.startTime}
            onChange={set('startTime')}
          />
          <TextField
            label={t('outagesAdmin.endDate')}
            type="date"
            value={draft.endDate}
            onChange={set('endDate')}
          />
          <TextField
            label={t('outagesAdmin.endTime')}
            type="time"
            value={draft.endTime}
            onChange={set('endTime')}
          />
          <Button type="submit" className="md:col-span-4" disabled={reschedule.isPending}>
            {t('outagesAdmin.reschedule')}
          </Button>
        </form>
      )}

      {mode === 'cancel' && (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            cancel.mutate();
          }}
        >
          <TextField
            label={t('outagesAdmin.cancelReason')}
            required
            minLength={5}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <Button
            type="submit"
            variant="danger"
            className="self-start"
            disabled={cancel.isPending || cancelReason.trim().length < 5}
          >
            {t('outagesAdmin.confirmCancel')}
          </Button>
        </form>
      )}
    </li>
  );
}
