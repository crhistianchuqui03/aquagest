import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  INCIDENT_TYPES,
  type IncidentDetail,
  type IncidentType,
  type SectorOption,
} from '@aquagest/shared';
import { LocationPicker, TypeIcon } from '../../components/incidents';
import { Alert, Button, TextField, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { checkPhotos, MAX_PHOTOS, type PhotoProblem } from '../../lib/incidents';

type Point = { lat: number; lng: number };

/** Reportar una incidencia: tipo → ubicación y fotos → descripción. */
export function ReportPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);
  const [type, setType] = useState<IncidentType | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [address, setAddress] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoProblem, setPhotoProblem] = useState<PhotoProblem | null>(null);
  const [description, setDescription] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState(false);
  // Un id por borrador: si el envío se repite, la API no duplica el reporte.
  const clientId = useMemo(() => crypto.randomUUID(), []);
  const fileInput = useRef<HTMLInputElement>(null);

  const sector = useQuery({
    queryKey: ['sectors', 'locate', point?.lat, point?.lng],
    queryFn: () =>
      apiFetch<{ sector: SectorOption | null }>(
        `/sectors/locate?lat=${point!.lat}&lng=${point!.lng}`,
      ),
    enabled: point !== null,
  });

  const previews = useMemo(() => photos.map((file) => URL.createObjectURL(file)), [photos]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set('type', type!);
      form.set('description', description.trim());
      form.set('latitude', String(point!.lat));
      form.set('longitude', String(point!.lng));
      if (address.trim()) form.set('address', address.trim());
      form.set('clientId', clientId);
      photos.forEach((photo) => form.append('photos', photo));
      return apiFetch<IncidentDetail>('/incidents', { method: 'POST', body: form });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['incidents'] });
      setStep(4);
    },
  });

  function useGps() {
    if (!('geolocation' in navigator)) {
      setGpsError(true);
      return;
    }
    setLocating(true);
    setGpsError(false);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPoint({ lat: coords.latitude, lng: coords.longitude });
        setLocating(false);
      },
      () => {
        setGpsError(true);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  function addPhotos(list: FileList | null) {
    if (!list) return;
    const { files, problem } = checkPhotos(photos, Array.from(list));
    setPhotos(files);
    setPhotoProblem(problem);
    if (fileInput.current) fileInput.current.value = '';
  }

  const canContinue =
    step === 1 ? type !== null : step === 2 ? point !== null : description.trim().length >= 10;

  if (step === 4 && submit.data) {
    return (
      <div className="flex flex-col items-center gap-4 pt-6 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-green-700 text-white">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold">{t('report.sentTitle')}</h1>
        <p className="text-2xl font-bold text-agua-900">
          {t('report.sentNumber', { number: submit.data.number })}
        </p>
        <p className="text-lg text-slate-700">{t('report.sentText')}</p>
        <Link
          to={`/app/mis-reportes/${submit.data.id}`}
          className="w-full rounded-lg bg-agua-700 px-5 py-3 text-lg font-semibold text-white"
        >
          {t('report.seeReport')}
        </Link>
        <Link
          to="/app"
          className="w-full rounded-lg border-2 border-agua-700 px-5 py-3 text-lg font-semibold text-agua-900"
        >
          {t('report.goHome')}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">{t('report.title')}</h1>
        <p className="text-base text-slate-700">{t('report.step', { step })}</p>
        <div className="h-2 overflow-hidden rounded bg-slate-200" aria-hidden="true">
          <div
            className="h-full bg-agua-700 transition-all"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>
      </div>

      {submit.isError && <Alert>{errorMessage(submit.error, t)}</Alert>}

      {step === 1 && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-2xl font-bold">{t('report.whatTitle')}</legend>
          <div role="radiogroup" className="grid grid-cols-2 gap-3">
            {INCIDENT_TYPES.map((value) => {
              const selected = type === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setType(value)}
                  className={cx(
                    'flex min-h-28 flex-col items-start gap-1 rounded-xl p-3 text-left',
                    selected
                      ? 'border-[3px] border-agua-700 bg-agua-700 text-white'
                      : 'border-2 border-slate-300 bg-white',
                  )}
                >
                  <TypeIcon type={value} size={28} />
                  <span className="text-lg font-bold">{t(`incidentTypes.${value}`)}</span>
                  <span className={cx('text-sm', selected ? 'text-agua-50' : 'text-slate-600')}>
                    {t(`incidentHints.${value}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">{t('report.whereTitle')}</h2>
          <Button type="button" onClick={useGps} disabled={locating}>
            {locating ? t('report.locating') : t('report.useGps')}
          </Button>
          {gpsError && <Alert>{t('report.gpsDenied')}</Alert>}
          <p className="text-base text-slate-700">{t('report.pickOnMap')}</p>
          <LocationPicker
            value={point}
            onPick={(lat, lng) => setPoint({ lat, lng })}
            label={t('report.whereTitle')}
          />
          {point && (
            <p className="text-lg font-semibold" aria-live="polite">
              {sector.data?.sector
                ? t('report.detectedSector', { sector: sector.data.sector.name })
                : sector.isSuccess
                  ? t('report.outsideSectors')
                  : ''}
            </p>
          )}
          <TextField
            label={t('report.address')}
            hint={t('report.addressHint')}
            optionalLabel={t('common.optional')}
            maxLength={200}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />

          <h2 className="text-xl font-bold">
            {t('report.photosTitle')}{' '}
            <span className="font-normal text-slate-600">({t('common.optional')})</span>
          </h2>
          <p className="text-base text-slate-700">{t('report.photosHint')}</p>
          {photoProblem && (
            <Alert>
              {t(
                photoProblem.key,
                'name' in photoProblem ? { name: photoProblem.name } : undefined,
              )}
            </Alert>
          )}
          <div className="grid grid-cols-3 gap-2">
            {previews.map((url, i) => (
              <div
                key={url}
                className="relative aspect-square overflow-hidden rounded-lg bg-slate-200"
              >
                <img src={url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label={t('report.removePhoto', { n: i + 1 })}
                  onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-agua-700 bg-agua-50 p-2 text-center text-sm font-semibold text-agua-900">
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
                {t('report.addPhoto')}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  multiple
                  className="sr-only"
                  onChange={(e) => addPhotos(e.target.files)}
                />
              </label>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold">{t('report.detailsTitle')}</h2>
          <label htmlFor="descripcion" className="font-semibold">
            {t('report.description')}
          </label>
          <textarea
            id="descripcion"
            rows={4}
            maxLength={1000}
            aria-describedby="descripcion-ayuda"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border-2 border-slate-500 p-3 text-lg"
          />
          <p id="descripcion-ayuda" className="text-base text-slate-600">
            {t('report.descriptionHint')}
          </p>
          <section className="flex flex-col gap-1 rounded-xl bg-slate-100 p-4 text-lg">
            <h3 className="font-bold">{t('report.summary')}</h3>
            <p>
              <b>{t('report.summaryType')}:</b> {type && t(`incidentTypes.${type}`)}
            </p>
            <p>
              <b>{t('report.summaryPlace')}:</b>{' '}
              {address.trim() ||
                sector.data?.sector?.name ||
                `${point?.lat.toFixed(5)}, ${point?.lng.toFixed(5)}`}
            </p>
            <p>
              <b>{t('report.summaryPhotos')}:</b> {photos.length || t('report.noPhotos')}
            </p>
          </section>
        </div>
      )}

      <div className="flex gap-3">
        {step > 1 ? (
          <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>
            {t('report.previous')}
          </Button>
        ) : (
          <Link
            to="/app"
            className="rounded-lg border-2 border-agua-700 px-5 py-3 text-lg font-semibold text-agua-900"
          >
            {t('common.cancel')}
          </Link>
        )}
        {step < 3 ? (
          <Button
            type="button"
            className="flex-1"
            disabled={!canContinue}
            onClick={() => setStep(step + 1)}
          >
            {t('report.next')}
          </Button>
        ) : (
          <Button
            type="button"
            className="flex-1"
            disabled={!canContinue || submit.isPending}
            onClick={() => submit.mutate()}
          >
            {submit.isPending ? t('report.sending') : t('report.send')}
          </Button>
        )}
      </div>
      {step === 2 && !point && (
        <p className="text-base text-slate-600">{t('report.needLocation')}</p>
      )}
      {step === 3 && !canContinue && (
        <p className="text-base text-slate-600">{t('report.needDescription')}</p>
      )}
    </div>
  );
}
