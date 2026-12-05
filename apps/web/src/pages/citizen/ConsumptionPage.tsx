import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  analyzeReading,
  limaParts,
  SUPPLY_NUMBER_REGEX,
  type ConsumptionAnalysis,
  type MeterReading,
  type ReadingsOverview,
  type SupplySummary,
} from '@aquagest/shared';
import { ConsumptionChart } from '../../components/ConsumptionChart';
import { AuthorizedPhoto } from '../../components/incidents';
import { Alert, Button, SelectField, TextField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { useMySupplies } from '../../lib/claims';
import { errorMessage } from '../../lib/errors';
import { formatDateInline } from '../../lib/format';
import { MAX_PHOTO_BYTES } from '../../lib/incidents';

const toIso = (dateKey: string) => `${dateKey}T12:00:00Z`;

/** Mi consumo: gráfico, registro de lectura con foto y alerta de consumo anómalo. */
export function ConsumptionPage() {
  const t = useT();
  const supplies = useMySupplies();
  const [supplyId, setSupplyId] = useState('');

  useEffect(() => {
    if (!supplyId && supplies.data?.[0]) setSupplyId(supplies.data[0].id);
  }, [supplies.data, supplyId]);

  if (supplies.isSuccess && supplies.data.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold">{t('consumption.title')}</h1>
        <p className="text-lg">{t('consumption.noSupplies')}</p>
        <LinkSupply />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{t('consumption.title')}</h1>
      {(supplies.data?.length ?? 0) > 1 && (
        <SelectField
          label={t('consumption.supply')}
          value={supplyId}
          onChange={(e) => setSupplyId(e.target.value)}
        >
          {supplies.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.number}
              {s.address ? ` · ${s.address}` : ''}
            </option>
          ))}
        </SelectField>
      )}
      {supplyId && <SupplyConsumption key={supplyId} supplyId={supplyId} />}
    </div>
  );
}

function SupplyConsumption({ supplyId }: { supplyId: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ['readings', supplyId],
    queryFn: () => apiFetch<ReadingsOverview>(`/supplies/${supplyId}/readings`),
  });
  const [result, setResult] = useState<ConsumptionAnalysis | null>(null);

  if (overview.isError) return <Alert>{errorMessage(overview.error, t)}</Alert>;
  const data = overview.data;
  if (!data) return <p role="status">{t('common.loading')}</p>;

  const latest = data.readings[0];
  return (
    <>
      <p className="text-base text-slate-700">
        {t('consumption.supply')} <span className="font-mono font-bold">{data.supply.number}</span>
        {data.supply.address ? ` · ${data.supply.address}` : ''}
        {data.supply.sectorName ? ` · ${data.supply.sectorName}` : ''}
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">{t('consumption.chartTitle')}</h2>
        {data.periods.length > 0 ? (
          <ConsumptionChart
            periods={data.periods}
            average={data.average}
            lastAnomalous={latest?.isAnomalous ?? false}
          />
        ) : (
          <p>{t('consumption.noHistory')}</p>
        )}
      </section>

      {result ? (
        <AnalysisCard analysis={result} />
      ) : (
        latest?.consumption !== null && latest && <LatestCard reading={latest} />
      )}

      <RegisterReading
        supplyId={supplyId}
        overview={data}
        onSaved={(analysis) => {
          setResult(analysis);
          void queryClient.invalidateQueries({ queryKey: ['readings', supplyId] });
        }}
      />

      <History supplyId={supplyId} readings={data.readings} />
    </>
  );
}

function AnalysisCard({ analysis }: { analysis: ConsumptionAnalysis }) {
  const t = useT();
  if (analysis.status === 'ANOMALOUS') {
    return (
      <section
        role="alert"
        className="flex flex-col gap-2 rounded-xl border-2 border-red-700 bg-red-50 p-4"
      >
        <h2 className="text-xl font-bold text-red-900">{t('consumption.anomalousTitle')}</h2>
        <p className="text-lg">
          {t('consumption.anomalousText', {
            consumption: analysis.consumption ?? 0,
            deviation: Math.round(analysis.deviationPercent ?? 0),
            avg: analysis.average ?? 0,
          })}
        </p>
        <p className="text-base text-slate-800">{t('consumption.anomalousTips')}</p>
        <Link
          to="/app/reclamos/nuevo"
          className="rounded-lg bg-red-700 px-4 py-3 text-center text-lg font-semibold text-white"
        >
          {t('consumption.makeClaim')}
        </Link>
      </section>
    );
  }
  if (analysis.status === 'NORMAL' || analysis.status === 'INSUFFICIENT_HISTORY') {
    return (
      <section
        role="status"
        className="flex flex-col gap-1 rounded-xl border-2 border-green-700 bg-green-50 p-4"
      >
        <h2 className="text-xl font-bold text-green-900">{t('consumption.normalTitle')}</h2>
        <p className="text-lg">
          {t('consumption.normalText', { consumption: analysis.consumption ?? 0 })}
        </p>
      </section>
    );
  }
  return <Alert kind="success">{t('consumption.savedFirst')}</Alert>;
}

/** Estado de la última lectura guardada (al volver a la pantalla). */
function LatestCard({ reading }: { reading: MeterReading }) {
  return (
    <AnalysisCard
      analysis={{
        status: reading.isAnomalous ? 'ANOMALOUS' : 'NORMAL',
        previous: null,
        days: null,
        consumption: reading.consumption,
        monthly: null,
        average: reading.averageConsumption,
        deviationPercent: reading.deviationPercent,
        isAnomalous: reading.isAnomalous,
        periodsUsed: 0,
      }}
    />
  );
}

function RegisterReading({
  supplyId,
  overview,
  onSaved,
}: {
  supplyId: string;
  overview: ReadingsOverview;
  onSaved: (analysis: ConsumptionAnalysis) => void;
}) {
  const t = useT();
  const today = limaParts(new Date()).dateKey;
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const history = useMemo(
    () => overview.readings.map((r) => ({ readingDate: r.readingDate, value: r.value })),
    [overview.readings],
  );
  const previous = overview.readings[0];
  const numeric = Number(value.replace(',', '.'));
  const analysis =
    value && Number.isFinite(numeric)
      ? analyzeReading(history, { readingDate: date, value: numeric }, overview.thresholdPercent)
      : null;
  const blocked =
    !analysis || analysis.status === 'LOWER_THAN_PREVIOUS' || analysis.status === 'NOT_AFTER_LAST';

  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set('value', String(numeric));
      form.set('readingDate', date);
      form.set('photo', photo!);
      return apiFetch<{ reading: MeterReading; analysis: ConsumptionAnalysis }>(
        `/supplies/${supplyId}/readings`,
        {
          method: 'POST',
          body: form,
        },
      );
    },
    onSuccess: ({ analysis: saved }) => {
      setValue('');
      setPhoto(null);
      onSaved(saved);
    },
  });

  function pickPhoto(file: File | undefined) {
    setPhotoError(null);
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError(t('report.photoWrongType', { name: file.name }));
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError(t('report.photoTooBig', { name: file.name }));
      return;
    }
    setPhoto(file);
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border-2 border-slate-200 p-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!blocked && photo) save.mutate();
      }}
    >
      <h2 className="text-xl font-bold">{t('consumption.registerTitle')}</h2>
      {save.isError && <Alert>{errorMessage(save.error, t)}</Alert>}

      <div className="flex flex-col gap-2">
        <span className="font-semibold">{t('consumption.photo')}</span>
        {preview && <img src={preview} alt="" className="max-h-48 rounded-lg object-contain" />}
        <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-agua-700 bg-agua-50 px-3 text-center font-semibold text-agua-900">
          {photo ? t('consumption.changePhoto') : t('consumption.takePhoto')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            onChange={(e) => pickPhoto(e.target.files?.[0])}
          />
        </label>
        <span className="text-sm text-slate-600">{t('consumption.photoHint')}</span>
        {photoError && <Alert>{photoError}</Alert>}
      </div>

      <TextField
        label={t('consumption.value')}
        hint={
          previous
            ? t('consumption.valueHint', {
                prev: previous.value,
                date: formatDateInline(toIso(previous.readingDate)),
              })
            : t('consumption.valueHintFirst')
        }
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^0-9.,]/g, ''))}
        className="font-mono text-2xl"
      />
      <TextField
        label={t('consumption.date')}
        type="date"
        max={today}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />

      {analysis && (
        <p
          aria-live="polite"
          className={cx(
            'rounded-lg p-3 text-base font-semibold',
            analysis.status === 'ANOMALOUS' || blocked
              ? 'bg-red-50 text-red-900'
              : 'bg-agua-50 text-agua-900',
          )}
        >
          {t(`consumption.preview.${analysis.status}`, {
            consumption: analysis.consumption ?? 0,
            monthly: analysis.monthly ?? 0,
            deviation: Math.round(analysis.deviationPercent ?? 0),
            prev: analysis.previous?.value ?? 0,
          })}
        </p>
      )}
      {!photo && value && <p className="text-sm text-slate-600">{t('consumption.needPhoto')}</p>}
      <Button type="submit" disabled={blocked || !photo || save.isPending}>
        {save.isPending ? t('consumption.saving') : t('consumption.save')}
      </Button>
    </form>
  );
}

function History({ supplyId, readings }: { supplyId: string; readings: MeterReading[] }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-bold">{t('consumption.historyTitle')}</h2>
      {readings.length === 0 && <p>{t('consumption.historyEmpty')}</p>}
      <ul className="flex flex-col divide-y divide-slate-200 rounded-xl border-2 border-slate-200">
        {readings.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex flex-col">
                <span className="font-semibold">{formatDateInline(toIso(r.readingDate))}</span>
                <span className="font-mono text-slate-700">
                  {t('consumption.reading', { value: r.value })}
                  {r.consumption !== null
                    ? ` · ${t('consumption.consumed', { consumption: r.consumption })}`
                    : ''}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {r.isAnomalous && (
                  <span className="rounded bg-red-700 px-2 py-0.5 text-sm font-semibold text-white">
                    {t('consumption.anomalousBadge')}
                  </span>
                )}
                {r.hasPhoto && (
                  <button
                    type="button"
                    className="min-h-11 font-semibold text-agua-700 underline"
                    aria-expanded={open === r.id}
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                  >
                    {open === r.id ? t('consumption.hidePhoto') : t('consumption.seePhoto')}
                  </button>
                )}
              </span>
            </div>
            {open === r.id && (
              <AuthorizedPhoto
                src={`/supplies/${supplyId}/readings/${r.id}/photo`}
                alt={t('consumption.photoAlt', { date: formatDateInline(toIso(r.readingDate)) })}
                className="max-h-64 w-full rounded-lg"
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Asocia un número de suministro cuando el ciudadano aún no tiene ninguno. */
function LinkSupply() {
  const t = useT();
  const queryClient = useQueryClient();
  const [number, setNumber] = useState('');
  const link = useMutation({
    mutationFn: () =>
      apiFetch<SupplySummary[]>('/supplies/mine', { method: 'POST', body: { number } }),
    onSuccess: (list) => queryClient.setQueryData(['supplies', 'mine'], list),
  });
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-slate-100 p-4">
      {link.isError && <Alert>{errorMessage(link.error, t)}</Alert>}
      <TextField
        label={t('claims.supplyNumber')}
        hint={t('claims.supplyHint')}
        inputMode="numeric"
        maxLength={12}
        value={number}
        onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
      />
      <Button
        type="button"
        className="self-start"
        disabled={!SUPPLY_NUMBER_REGEX.test(number) || link.isPending}
        onClick={() => link.mutate()}
      >
        {t('claims.linkSupply')}
      </Button>
    </div>
  );
}
