import { useQuery } from '@tanstack/react-query';
import type {
  Crew,
  IncidentDetail,
  IncidentMapPoint,
  IncidentStatus,
  IncidentType,
} from '@aquagest/shared';
import { apiFetch } from './api';

/** Colores por tipo: se distinguen también por luminosidad, no solo por tono. */
export const TYPE_COLORS: Record<IncidentType, string> = {
  FUGA: '#1d4ed8',
  DESAGUE_COLAPSADO: '#7c2d12',
  AGUA_TURBIA: '#b45309',
  SIN_AGUA: '#b91c1c',
  BAJA_PRESION: '#0f766e',
  OTRO: '#475569',
};

/** Iconos de trazo (24×24) por tipo. */
export const TYPE_ICONS: Record<IncidentType, string> = {
  FUGA: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
  DESAGUE_COLAPSADO:
    'M2 6c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2M2 12c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2M2 18c2 0 2 2 4 2s2-2 4-2 2 2 4 2 2-2 4-2 2 2 4 2',
  AGUA_TURBIA: 'M5 3h14l-2 18H7Z M6 9h12',
  SIN_AGUA: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20Z M4.9 4.9l14.2 14.2',
  BAJA_PRESION: 'M12 14l4-4 M3.3 19a10 10 0 1 1 17.4 0',
  OTRO: 'M5 12h.01M12 12h.01M19 12h.01',
};

export const STATUS_BADGE: Record<IncidentStatus, string> = {
  REPORTADA: 'bg-slate-200 text-slate-900',
  EN_REVISION: 'bg-sky-100 text-sky-950',
  ASIGNADA: 'bg-violet-100 text-violet-950',
  EN_ATENCION: 'bg-amber-100 text-amber-950',
  RESUELTA: 'bg-green-100 text-green-950',
  DESCARTADA: 'bg-slate-100 text-slate-700',
};

export const useIncidentMap = (params: { open: boolean; type: IncidentType | null }) =>
  useQuery({
    queryKey: ['incidents', 'map', params.open, params.type ?? 'ALL'],
    queryFn: () => {
      const search = new URLSearchParams({ open: String(params.open) });
      if (params.type) search.set('type', params.type);
      return apiFetch<IncidentMapPoint[]>(`/incidents/map?${search.toString()}`);
    },
    staleTime: 60_000,
  });

export const useIncidentDetail = (id: string | null | undefined) =>
  useQuery({
    queryKey: ['incidents', 'detail', id],
    queryFn: () => apiFetch<IncidentDetail>(`/incidents/${id}`),
    enabled: Boolean(id),
  });

export const useCrews = (enabled = true) =>
  useQuery({
    queryKey: ['crews'],
    queryFn: () => apiFetch<Crew[]>('/crews'),
    enabled,
    staleTime: 60_000,
  });

/** Validación de fotos en el cliente (la API vuelve a validarlas por contenido). */
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export type PhotoProblem =
  | { key: 'report.tooManyPhotos' }
  | { key: 'report.photoTooBig' | 'report.photoWrongType'; name: string };

export function checkPhotos(
  current: File[],
  added: File[],
): { files: File[]; problem: PhotoProblem | null } {
  const files = [...current];
  for (const file of added) {
    if (files.length >= MAX_PHOTOS) return { files, problem: { key: 'report.tooManyPhotos' } };
    if (!ACCEPTED.includes(file.type))
      return { files, problem: { key: 'report.photoWrongType', name: file.name } };
    if (file.size > MAX_PHOTO_BYTES)
      return { files, problem: { key: 'report.photoTooBig', name: file.name } };
    files.push(file);
  }
  return { files, problem: null };
}
