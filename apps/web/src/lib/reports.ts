import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DashboardSummary, ExportType } from '@aquagest/shared';
import { apiFetch, apiFetchFile } from './api';

export interface DateRange {
  from: string;
  to: string;
}

export const useDashboard = (range: DateRange) =>
  useQuery({
    queryKey: ['dashboard', range.from, range.to],
    queryFn: () =>
      apiFetch<DashboardSummary>(`/dashboard?${new URLSearchParams({ ...range }).toString()}`),
    placeholderData: keepPreviousData,
    // Indicadores "en vivo": se refrescan solos cada minuto.
    refetchInterval: 60_000,
  });

/**
 * Escala del mapa de calor: un solo tono (naranja) de claro a oscuro; más
 * oscuro = más incidencias. 0 incidencias = sin relleno.
 */
export const HEAT_STEPS = ['#fed7aa', '#fdba74', '#fb923c', '#ea580c', '#9a3412'] as const;

/**
 * Divide 1..max en hasta 5 tramos iguales. Con pocos valores (max < 5) usa
 * solo los tonos más oscuros, que se distinguen mejor sobre el mapa.
 */
function heatScale(max: number) {
  const steps = Math.min(HEAT_STEPS.length, Math.max(0, Math.floor(max)));
  return { steps, colors: HEAT_STEPS.slice(HEAT_STEPS.length - steps) };
}

export function heatColor(value: number, max: number): string | null {
  const { steps, colors } = heatScale(max);
  if (value <= 0 || steps === 0) return null;
  const bucket = Math.min(steps, Math.ceil((value * steps) / max));
  return colors[bucket - 1];
}

/** Tramos de la leyenda: qué valores cubre cada color. */
export function heatLegend(max: number): { color: string; from: number; to: number }[] {
  const { steps, colors } = heatScale(max);
  return colors.map((color, i) => ({
    color,
    from: Math.floor((i * max) / steps) + 1,
    to: Math.floor(((i + 1) * max) / steps),
  }));
}

/** "attachment; filename="x.csv"" → "x.csv". */
export function filenameFrom(disposition: string | null, fallback: string): string {
  const match = disposition?.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? fallback;
}

/** Descarga el CSV y lo guarda con el nombre que propone la API. */
export async function downloadExport(
  type: ExportType,
  range: DateRange,
): Promise<{ rows: number; truncated: boolean }> {
  const { blob, headers } = await apiFetchFile(
    `/exports/${type}?${new URLSearchParams({ ...range }).toString()}`,
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filenameFrom(
    headers.get('Content-Disposition'),
    `aquagest-${type}-${range.from}_${range.to}.csv`,
  );
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return {
    rows: Number(headers.get('X-Export-Rows') ?? 0),
    truncated: headers.get('X-Export-Truncated') === 'true',
  };
}

/** Horas → texto corto: "5 h", "1,5 días". */
export function formatDuration(
  hours: number | null,
): { value: string; unit: 'hours' | 'days' } | null {
  if (hours === null) return null;
  if (hours < 48) return { value: formatNumber(hours), unit: 'hours' };
  return { value: formatNumber(Math.round((hours / 24) * 10) / 10), unit: 'days' };
}

export const formatNumber = (n: number) =>
  new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(n);
