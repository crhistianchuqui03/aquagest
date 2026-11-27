import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ScheduleItem, SectorDetail, SectorFeatureCollection } from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import {
  boundaryToVertices,
  PolygonEditor,
  verticesToBoundary,
  type Vertex,
} from '../../components/PolygonEditor';
import { ScheduleEditor } from '../../components/ScheduleEditor';
import { Alert, Button, TextField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useSectorDetail, useSectorsGeo } from '../../lib/queries';

/** Crear (ruta /nuevo) o editar un sector: datos, polígono y horario semanal. */
export function SectorEditorPage() {
  const t = useT();
  const { id } = useParams();
  const isNew = !id;
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sector = useSectorDetail(id);
  const geo = useSectorsGeo();

  const canEditData = user?.role === 'ADMIN';
  const canEditSchedule = user?.role === 'ADMIN' || user?.role === 'SUPERVISOR';

  const [form, setForm] = useState({ code: '', name: '', description: '', isActive: true });
  const [vertices, setVertices] = useState<Vertex[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!sector.data) return;
    const { code, name, description, isActive, boundary } = sector.data;
    setForm({ code, name, description: description ?? '', isActive });
    setVertices(boundaryToVertices(boundary));
  }, [sector.data]);

  // Los demás sectores sirven de referencia para no superponer polígonos.
  const others = useMemo<SectorFeatureCollection | undefined>(
    () =>
      geo.data && {
        type: 'FeatureCollection',
        features: geo.data.features.filter((f) => f.properties.id !== id),
      },
    [geo.data, id],
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['sectors'] });

  const saveSector = useMutation({
    mutationFn: () => {
      const boundary = verticesToBoundary(vertices);
      const body = { ...form, boundary };
      return isNew
        ? apiFetch<SectorDetail>('/sectors', { method: 'POST', body })
        : apiFetch<SectorDetail>(`/sectors/${id}`, { method: 'PATCH', body });
    },
    onSuccess: async (saved) => {
      await invalidate();
      setFeedback({ kind: 'success', text: t('common.saved') });
      if (isNew) navigate(`/panel/sectores/${saved.id}`, { replace: true });
    },
    onError: (error) => setFeedback({ kind: 'error', text: errorMessage(error, t) }),
  });

  const saveSchedule = useMutation({
    mutationFn: (items: Pick<ScheduleItem, 'dayOfWeek' | 'startTime' | 'endTime'>[]) =>
      apiFetch<ScheduleItem[]>(`/sectors/${id}/schedules`, { method: 'PUT', body: { items } }),
    onSuccess: async () => {
      await invalidate();
      setFeedback({ kind: 'success', text: t('common.saved') });
    },
    onError: (error) => setFeedback({ kind: 'error', text: errorMessage(error, t) }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (vertices.length < 3) {
      setFeedback({ kind: 'error', text: t('sectorsAdmin.needPolygon') });
      return;
    }
    saveSector.mutate();
  }

  const set = (field: 'code' | 'name' | 'description') => (e: { target: { value: string } }) =>
    setForm((prev) => ({
      ...prev,
      [field]: field === 'code' ? e.target.value.toUpperCase() : e.target.value,
    }));

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <Link to="/panel/sectores" className="font-semibold text-agua-700 underline">
        ← {t('common.back')}
      </Link>
      <h1 className="text-3xl font-bold">
        {isNew ? t('sectorsAdmin.createTitle') : `${t('sectorsAdmin.editTitle')}: ${form.name}`}
      </h1>
      {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}
      {!canEditData && <p className="text-slate-700">{t('sectorsAdmin.readOnly')}</p>}

      <form onSubmit={submit} className="flex flex-col gap-6">
        <section className="grid gap-4 md:grid-cols-2">
          <h2 className="text-xl font-semibold md:col-span-2">{t('sectorsAdmin.dataTitle')}</h2>
          <TextField
            label={t('sectorsAdmin.code')}
            required
            disabled={!canEditData}
            value={form.code}
            onChange={set('code')}
          />
          <TextField
            label={t('sectorsAdmin.name')}
            required
            disabled={!canEditData}
            value={form.name}
            onChange={set('name')}
          />
          <div className="md:col-span-2">
            <TextField
              label={t('sectorsAdmin.description')}
              optionalLabel={t('common.optional')}
              disabled={!canEditData}
              value={form.description}
              onChange={set('description')}
            />
          </div>
          <label className="flex items-center gap-2 text-lg">
            <input
              type="checkbox"
              className="h-5 w-5"
              disabled={!canEditData}
              checked={form.isActive}
              onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
            />
            {t('sectorsAdmin.active')}
          </label>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t('sectorsAdmin.boundaryTitle')}</h2>
          <p className="text-base text-slate-700">{t('sectorsAdmin.otherSectorsLegend')}</p>
          <PolygonEditor
            value={vertices}
            onChange={setVertices}
            others={others}
            readOnly={!canEditData}
          />
        </section>

        {canEditData && (
          <Button type="submit" className="self-start" disabled={saveSector.isPending}>
            {t('sectorsAdmin.saveSector')}
          </Button>
        )}
      </form>

      {!isNew && sector.data && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t('sectorsAdmin.scheduleTitle')}</h2>
          {canEditSchedule ? (
            <ScheduleEditor
              initial={sector.data.schedules}
              saving={saveSchedule.isPending}
              onSave={(items) => saveSchedule.mutate(items)}
            />
          ) : (
            <ul>
              {sector.data.schedules.map((s) => (
                <li key={s.id}>
                  {t(`days.${s.dayOfWeek}`)}: {s.startTime} – {s.endTime}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
