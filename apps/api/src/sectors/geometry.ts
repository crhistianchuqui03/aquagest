import { z } from 'zod';
import type { SectorBoundary } from '@aquagest/shared';

/**
 * Límites aproximados del Perú. Sirven para detectar el error más común al
 * pegar GeoJSON: invertir el orden y escribir [latitud, longitud].
 */
const PERU_BBOX = { minLng: -81.5, maxLng: -68.5, minLat: -18.5, maxLat: 0.1 };

const position = z
  .tuple([z.number().finite(), z.number().finite()])
  .refine(
    ([lng, lat]) =>
      lng >= PERU_BBOX.minLng &&
      lng <= PERU_BBOX.maxLng &&
      lat >= PERU_BBOX.minLat &&
      lat <= PERU_BBOX.maxLat,
    'Hay coordenadas fuera del Perú: revisa que el orden sea [longitud, latitud]',
  );

const ring = z
  .array(position)
  .min(4, 'Cada anillo necesita al menos 4 puntos (3 vértices + cierre)')
  .refine((points) => {
    const [first, last] = [points[0], points[points.length - 1]];
    return first[0] === last[0] && first[1] === last[1];
  }, 'El polígono debe cerrarse: el último punto debe ser igual al primero');

const polygon = z.array(ring).min(1);

export const boundarySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: polygon }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon).min(1) }),
]);

/** Valida la forma del GeoJSON. Devuelve el mensaje de error o la geometría limpia. */
export function parseBoundary(
  value: unknown,
): { ok: true; boundary: SectorBoundary } | { ok: false; error: string } {
  const result = boundarySchema.safeParse(value);
  if (result.success) return { ok: true, boundary: result.data as SectorBoundary };
  const issue = result.error.issues[0];
  const message =
    issue.code === 'invalid_union_discriminator'
      ? 'El límite debe ser un GeoJSON de tipo Polygon o MultiPolygon'
      : issue.message;
  return { ok: false, error: message };
}
